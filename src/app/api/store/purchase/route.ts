import { NextRequest, NextResponse } from 'next/server';
import { adminDb, adminAuth } from '@/firebase/admin-init';
import { randomBytes } from 'node:crypto';
import { activationClaimId } from '@/lib/student-entitlement';
import { calendarMonthsFrom, isValidSubscriptionMonths, subscriptionPeriod } from '@/lib/subscription-period';
import { FieldValue } from 'firebase-admin/firestore';
import { defaultStoreConfig, StoreConfig, MockTestPackage, ReferboltSubscription } from '@/lib/store-config';
import { allowsLegacyBonus } from '@/lib/referral-bonus-policy';
import { readReferralBonusPolicy } from '@/lib/referral-bonus-policy-server';
import { resolveReferralCode } from '@/lib/referral-code';
import { IbaRemunerationPolicy, getIndiaWeekRange, ibaCommissionPercentage, ibaReferralShares } from '@/lib/iba-remuneration';

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized: Missing or invalid token' }, { status: 401 });
    }
    const token = authHeader.split('Bearer ')[1];
    
    let uid: string;
    let userEmail: string;
    let userName: string;
    try {
      const decodedToken = await adminAuth.verifyIdToken(token, true);
      uid = decodedToken.uid;
      userEmail = decodedToken.email || 'student@vidyaeducare.com';
      userName = decodedToken.name || 'Vidya EduCare Student';
    } catch (authError) {
      console.error('Token verification failed:', authError);
      return NextResponse.json({ error: 'Unauthorized: Invalid authentication' }, { status: 401 });
    }

    const { productId, productType, referralCode, referralCode2, purchaseRequestId, expectedMonths } = await request.json();

    if (purchaseRequestId && !/^[A-Za-z0-9_-]{8,100}$/.test(purchaseRequestId)) {
      return NextResponse.json({ error: 'Invalid purchase request identifier.' }, { status: 400 });
    }

    // Fetch Store Config from Firestore
    const storeConfigRef = adminDb.collection('configs').doc('store');
    const storeConfigDoc = await storeConfigRef.get();
    const storeConfig: StoreConfig = storeConfigDoc.exists 
      ? (storeConfigDoc.data() as StoreConfig) 
      : defaultStoreConfig;

    // A published policy activates the reviewed weekly-ledger workflow. With no
    // applicable policy, the existing instant commission behaviour is preserved.
    const purchaseTime = new Date();
    const activePolicySnapshot = await adminDb.collection('ibaRemunerationPolicies')
      .where('active', '==', true)
      .where('status', '==', 'PUBLISHED')
      .get();
    const activePolicyDoc = activePolicySnapshot.docs
      .filter(doc => new Date(String(doc.data().effectiveFrom || 'invalid')) <= purchaseTime)
      .sort((a, b) => Number(b.data().version || 0) - Number(a.data().version || 0))[0];
    const activePolicy = activePolicyDoc
      ? ({ id: activePolicyDoc.id, ...activePolicyDoc.data() } as IbaRemunerationPolicy)
      : null;

    let selectedProduct: MockTestPackage | ReferboltSubscription | null = null;

    if (productType === 'mock') {
      const matches = storeConfig.mockTestPackages.filter(p => p.name === productId);
      if (matches.length > 1) return NextResponse.json({ error: 'Ambiguous subscription package. Contact support.' }, { status: 409 });
      selectedProduct = matches[0] || null;
    } else if (productType === 'referbolt') {
      selectedProduct = storeConfig.referboltSubscription.name === productId ? storeConfig.referboltSubscription : null;
    } else if (productType === 'ai_tool') {
      if (productId === 'ai_doubt') {
        selectedProduct = {
          name: "AI Doubt Solver",
          price: storeConfig.aiDoubtSolverPrice || 750,
          description: "Unlimited access to bilingual AI tutor to solve academic doubts.",
          gstRate: 18,
          hsnSacCode: '998313'
        } as any;
      } else if (productId === 'ai_notes') {
        selectedProduct = {
          name: "AI Notes Generator",
          price: storeConfig.aiNotesGeneratorPrice || 750,
          description: "Generate structured study notes and summaries from academic text.",
          gstRate: 18,
          hsnSacCode: '998313'
        } as any;
      }
    }

    if (!selectedProduct) {
      return NextResponse.json({ error: 'Product not found or invalid type.' }, { status: 404 });
    }

    const mockPackage = productType === 'mock' ? selectedProduct as MockTestPackage : null;
    if (mockPackage && (!isValidSubscriptionMonths(mockPackage.months) ||
        (mockPackage.freeAiMonths !== undefined && mockPackage.freeAiMonths !== 0 && !isValidSubscriptionMonths(mockPackage.freeAiMonths)))) {
      return NextResponse.json({ error: 'Invalid subscription duration. Contact support.' }, { status: 409 });
    }
    if (mockPackage && expectedMonths !== undefined && expectedMonths !== mockPackage.months) {
      return NextResponse.json({ error: 'Subscription duration has changed. Refresh the store before purchasing.' }, { status: 409 });
    }
    const period = mockPackage ? subscriptionPeriod(purchaseTime, mockPackage.months) : null;

    // Check Recommendation Discount Eligibility on Server (Fast-Mover: 2 referred clients who purchased in last 30 days)
    let recommendationDiscount = 0;
    let isEligibleForRecDiscount = false;
    if (productType === 'mock' && storeConfig.recommendationSettings) {
      const { windowDays, requiredCount, additionalDiscount } = storeConfig.recommendationSettings;
      
      const userDocRef = adminDb.collection('users').doc(uid);
      const userDoc = await userDocRef.get();
      if (userDoc.exists) {
        const joinDate = userDoc.data()?.joinDate ? new Date(userDoc.data()?.joinDate) : new Date();
        
        const txsSnap = await adminDb.collection('transactions')
          .where('user', '==', uid)
          .where('type', '==', 'Purchase')
          .orderBy('date', 'desc')
          .limit(1)
          .get();
        
        let lastPurchaseDate = null;
        if (!txsSnap.empty) {
          const d = txsSnap.docs[0].data().date;
          lastPurchaseDate = d.toDate ? d.toDate() : new Date(d);
        }
        
        const anchorDate = lastPurchaseDate && lastPurchaseDate > joinDate ? lastPurchaseDate : joinDate;
        const windowEnd = new Date(anchorDate.getTime() + (windowDays * 24 * 60 * 60 * 1000));
        const now = new Date();
        
        if (now <= windowEnd) {
          const clientsSnap = await adminDb.collection('clients')
            .where('referrerId', '==', uid)
            .get();
          
          let validCount = 0;
          clientsSnap.forEach(doc => {
            const data = doc.data();
            const pDate = new Date(data.purchaseDate);
            if (pDate >= anchorDate && pDate <= windowEnd) {
              validCount++;
            }
          });
          
          if (validCount >= requiredCount) {
            isEligibleForRecDiscount = true;
            recommendationDiscount = (additionalDiscount || 0) / 100;
          }
        }
      }
    }

    // Determine pricing and discount details
    let basePrice = selectedProduct.price;
    let gstRate = selectedProduct.gstRate;
    let priceDetails: {
      basePrice: number;
      discountDetails: {
        base: number;
        referral: number;
        special: number;
        recommendation: number;
        totalPercentage: number;
        totalAmount: number;
      };
      taxableAmount: number;
      gstRate: number;
      gstAmount: number;
      finalPrice: number;
      ibaUid: string | null;
      ibaUid2: string | null;
    };

    // Fetch buyer user document for custom discount override
    const buyerUserRef = adminDb.collection('users').doc(uid);
    const buyerUserDoc = await buyerUserRef.get();
    const buyerData = buyerUserDoc.exists ? buyerUserDoc.data() : null;

    if (productType === 'mock') {
      const mockItem = selectedProduct as MockTestPackage;
      const baseDiscount = (mockItem.baseDiscount || 0) / 100;
      
      let referralDiscount = 0;
      let ibaUid: string | null = null;
      let ibaUid2: string | null = null;
      
      const registeredWallet = typeof buyerData?.referredBy === 'string' ? await adminDb.collection('wallets').doc(buyerData.referredBy).get() : null;
      const primary = await resolveReferralCode(referralCode || registeredWallet?.data()?.referralCode, uid);
      if (primary && buyerData?.referredBy && primary.uid !== buyerData.referredBy) return NextResponse.json({error:'Referral attribution is already recorded. Contact support to review it.'},{status:400});
      const secondary = await resolveReferralCode(referralCode2, uid);
      if (primary && secondary && primary.uid === secondary.uid) return NextResponse.json({error:'Primary and secondary IBA codes must belong to different users.'},{status:400});
      ibaUid = primary?.uid || null; ibaUid2 = secondary?.uid || null;
      if (primary || secondary) referralDiscount = (mockItem.referralDiscount || 0) / 100;

      // Check user-specific discount override
      let specialDiscount = (mockItem.specialDiscount || 0) / 100;
      if (buyerData && typeof buyerData.discount_rate === 'number') {
        specialDiscount = buyerData.discount_rate / 100;
      }

      const totalDiscountFactor = baseDiscount + referralDiscount + specialDiscount + recommendationDiscount;
      
      // Formula: (Base + GST) = Total, Total - Discounts = Final Price
      const originalTotal = basePrice + (basePrice * (gstRate / 100));
      const discountAmount = originalTotal * totalDiscountFactor;
      const finalPrice = originalTotal - discountAmount;

      priceDetails = {
        basePrice: basePrice,
        discountDetails: {
          base: baseDiscount * 100,
          referral: referralDiscount * 100,
          special: specialDiscount * 100,
          recommendation: recommendationDiscount * 100,
          totalPercentage: totalDiscountFactor * 100,
          totalAmount: discountAmount,
        },
        taxableAmount: basePrice,
        gstRate: gstRate,
        gstAmount: basePrice * (gstRate / 100),
        finalPrice: finalPrice,
        ibaUid: ibaUid,
        ibaUid2: ibaUid2
      };
    } else {
      const gstAmount = basePrice * (gstRate / 100);
      const finalPrice = basePrice + gstAmount;

      priceDetails = {
        basePrice: basePrice,
        discountDetails: {
          base: 0,
          referral: 0,
          special: 0,
          recommendation: 0,
          totalPercentage: 0,
          totalAmount: 0,
        },
        taxableAmount: basePrice,
        gstRate: gstRate,
        gstAmount: gstAmount,
        finalPrice: finalPrice,
        ibaUid: null,
        ibaUid2: null
      };
    }

    const studentWalletRef = adminDb.collection('wallets').doc(uid);
    const invoiceNum = `INV-${Date.now().toString().slice(-6)}-${uid.slice(0, 4).toUpperCase()}`;

    const invoiceData = {
      invoiceNumber: invoiceNum,
      packageName: selectedProduct.name,
      basePrice: priceDetails.basePrice,
      discountDetails: priceDetails.discountDetails,
      taxableAmount: priceDetails.taxableAmount,
      gstRate: priceDetails.gstRate,
      gstAmount: priceDetails.gstAmount,
      finalPrice: priceDetails.finalPrice,
      hsnSacCode: selectedProduct.hsnSacCode || '999294',
      date: purchaseTime.toISOString(),
      ...(period ? { subscriptionPeriod: period } : {}),
      billingDetails: {
        email: userEmail,
        name: userName,
      },
      companyName: storeConfig.companyName || 'Vidya EduCare Private Ltd.',
      companyGstin: storeConfig.companyGstin || '27AACCV1234F1Z5',
      companyAddress: storeConfig.companyAddress || 'Mumbai, Maharashtra, India',
    };

    let activationCode: string | undefined;

    // Resolve Head Admin UID for crediting purchase revenue
    let adminUid: string | null = null;
    const adminsSnap = await adminDb.collection('admins')
      .where('role', '==', 'Head Admin')
      .limit(1)
      .get();
    if (!adminsSnap.empty) {
      adminUid = adminsSnap.docs[0].id;
    } else {
      // Fallback: search users collection by email
      const usersSnap = await adminDb.collection('users')
        .where('email', '==', 'admin@vidyaeducare.com')
        .limit(1)
        .get();
      if (!usersSnap.empty) {
        adminUid = usersSnap.docs[0].id;
      }
    }

    await adminDb.runTransaction(async (transaction) => {
      // 1. All Reads First
      const requestRef = purchaseRequestId ? adminDb.collection('purchaseRequests').doc(`${uid}_${purchaseRequestId}`) : null;
      const requestDoc = requestRef ? await transaction.get(requestRef) : null;
      if (requestDoc?.exists) throw new Error('This purchase request has already been processed. Refresh your transaction history before retrying.');
      // Prevent a catalog edit during checkout from silently changing the purchased term.
      if (mockPackage) {
        const currentConfigDoc = await transaction.get(storeConfigRef);
        const currentConfig = currentConfigDoc.exists ? currentConfigDoc.data() as StoreConfig : defaultStoreConfig;
        const matching = currentConfig.mockTestPackages.filter(p => p.name === productId);
        if (matching.length !== 1 || matching[0].months !== mockPackage.months ||
            (matching[0].freeAiMonths || 0) !== (mockPackage.freeAiMonths || 0)) {
          throw new Error('Subscription duration has changed. Refresh the store before purchasing.');
        }
      }
      const walletDoc = await transaction.get(studentWalletRef);
      if (!walletDoc.exists) {
        throw new Error('Wallet not found.');
      }
      
      const aiAccessRef = adminDb.collection('aiAccess').doc(uid);
      const aiAccessDoc = await transaction.get(aiAccessRef);

      const buyerUserRef = adminDb.collection('users').doc(uid);
      const buyerUserDocTrans = await transaction.get(buyerUserRef);

      let adminWalletDoc = null;
      if (adminUid) {
        adminWalletDoc = await transaction.get(adminDb.collection('wallets').doc(adminUid));
      }

      let ibaWalletDoc = null;
      let ibaUserDoc = null;
      if (priceDetails.ibaUid) {
        ibaWalletDoc = await transaction.get(adminDb.collection('wallets').doc(priceDetails.ibaUid));
        ibaUserDoc = await transaction.get(adminDb.collection('users').doc(priceDetails.ibaUid));
      }

      let ibaWalletDoc2 = null;
      let ibaUserDoc2 = null;
      if (priceDetails.ibaUid2) {
        ibaWalletDoc2 = await transaction.get(adminDb.collection('wallets').doc(priceDetails.ibaUid2));
        ibaUserDoc2 = await transaction.get(adminDb.collection('users').doc(priceDetails.ibaUid2));
      }

      const rewardRef = adminDb.collection('referralRewardClaims').doc(uid);
      const reward = await transaction.get(rewardRef);
      const registeredReferrer = buyerUserDocTrans.data()?.referredBy;
      const rewardUid = typeof registeredReferrer === 'string' ? registeredReferrer : priceDetails.ibaUid;
      const rewardWalletRef = rewardUid && rewardUid !== uid ? adminDb.collection('wallets').doc(rewardUid) : null;
      const rewardWallet = rewardWalletRef ? await transaction.get(rewardWalletRef) : null;
      const rewardOwner = rewardUid ? await transaction.get(adminDb.collection('users').doc(rewardUid)) : null;
      const legacyReward = await transaction.get(adminDb.collection('transactions').where('user','==',uid).where('type','==','Welcome Bonus').limit(1));
      const referrerReferboltDoc = rewardUid ? await transaction.get(adminDb.collection('referbolt').doc(rewardUid)) : null;
      const firstPaid = productType === 'mock' && priceDetails.finalPrice > 0 && buyerUserDocTrans.data()?.purchasedMockTest !== true;
      const policy = await readReferralBonusPolicy(transaction);
      const qualifiedReferral = firstPaid && legacyReward.empty && rewardWallet?.exists && rewardOwner?.exists && !['Banned','Inactive'].includes(rewardOwner.data()?.status) && rewardUid !== uid;
      const creditReward = qualifiedReferral && !reward.exists && allowsLegacyBonus(policy.mode);
      const registrationClaim = reward.data()?.trigger === 'REGISTRATION' && reward.data()?.referrerUid === rewardUid;
      const advanceReferBolt = qualifiedReferral && (!reward.exists || registrationClaim);
      const walletWrites = new Map<string, {ref: FirebaseFirestore.DocumentReference; data: Record<string, any>}>();
      function queueWallet(ref: FirebaseFirestore.DocumentReference, data: Record<string, any>, _options?: unknown) { walletWrites.set(ref.id,{ref,data:{...walletWrites.get(ref.id)?.data,...data}}); }

      // 2. Business Logic and Writes
      const currentBalance = walletDoc.data()?.balance || 0;
      if (currentBalance < priceDetails.finalPrice) {
        throw new Error('Insufficient wallet balance. Please add funds.');
      }

      queueWallet(studentWalletRef, { balance: currentBalance - priceDetails.finalPrice });

      // Mark user as having purchased a mock test
      if (productType === 'mock') {
        const mockItem = selectedProduct as MockTestPackage;
        const subscriptionExpiresAt = new Date(period!.expiresAt);
        transaction.set(buyerUserRef, {
          purchasedMockTest: true,
          mockTestSubscription: {
            productId: mockItem.months === 12 ? 'mock-arena-annual' : `mock-arena-${mockItem.months}-month`,
            productName: mockItem.name,
            purchasedAt: purchaseTime,
            durationMonths: period!.durationMonths,
            expiresAt: subscriptionExpiresAt,
            status: 'ACTIVE',
          },
        }, { merge: true });
      }

      // Credit purchase revenue to Head Admin wallet
      if (adminUid) {
        const adminWalletRef = adminDb.collection('wallets').doc(adminUid);
        const adminCurrentBalance = adminWalletDoc && adminWalletDoc.exists ? (adminWalletDoc.data()?.balance || 0) : 0;
        
        queueWallet(adminWalletRef, { 
          balance: adminCurrentBalance + priceDetails.finalPrice,
          coins: adminWalletDoc && adminWalletDoc.exists ? (adminWalletDoc.data()?.coins || 0) : 0,
          referralCode: adminWalletDoc && adminWalletDoc.exists ? (adminWalletDoc.data()?.referralCode || 'HEADADMIN') : 'HEADADMIN'
        }, { merge: true });

        const adminRevenueTxRef = adminDb.collection('transactions').doc();
        transaction.set(adminRevenueTxRef, {
          user: adminUid,
          amount: priceDetails.finalPrice,
          date: FieldValue.serverTimestamp(),
          description: `Revenue: Purchase of ${selectedProduct.name} by ${userName}`,
          status: 'Completed',
          type: 'deposit'
        });
      }

      const purchaseTxRef = adminDb.collection('transactions').doc();
      transaction.set(purchaseTxRef, {
        user: uid,
        amount: -priceDetails.finalPrice,
        date: FieldValue.serverTimestamp(),
        description: `Purchase: ${selectedProduct.name}`,
        status: 'Completed',
        type: 'Purchase',
        
        // Detailed Invoice Fields
        invoiceNumber: invoiceData.invoiceNumber,
        basePrice: invoiceData.basePrice,
        discountDetails: invoiceData.discountDetails,
        taxableAmount: invoiceData.taxableAmount,
        gstRate: invoiceData.gstRate,
        gstAmount: invoiceData.gstAmount,
        finalPrice: invoiceData.finalPrice,
        billingDetails: invoiceData.billingDetails,
        hsnSacCode: invoiceData.hsnSacCode,
        packageName: invoiceData.packageName,
        ...(period ? { subscriptionPeriod: period } : {}),
      });

      // Handle IBA Commissions
      if (priceDetails.ibaUid || priceDetails.ibaUid2) {
        const paidCommissionRate = ibaCommissionPercentage(storeConfig.ibaCommissionRate) ?? 10;
        const freeCommissionRate = ibaCommissionPercentage(storeConfig.freeIbaCommissionRate) ?? 5;
        const primary = priceDetails.ibaUid;
        const secondary = priceDetails.ibaUid2;
        const shares = ibaReferralShares(Boolean(primary), Boolean(secondary), storeConfig.ibaPrimarySplitPercentage);
        const referrals = [
          { uid: primary, wallet: ibaWalletDoc, user: ibaUserDoc, position: 'PRIMARY' as const, share: shares.primary },
          { uid: secondary, wallet: ibaWalletDoc2, user: ibaUserDoc2, position: 'SECONDARY' as const, share: shares.secondary },
        ];
        for (const referral of referrals) {
          if (!referral.uid || !referral.wallet?.exists) continue;
          const profile = referral.user?.data();
          const paid = profile?.purchasedMockTest === true;
          const override = ibaCommissionPercentage(profile?.commission_rate);
          if (activePolicy) {
            createPolicySale(transaction, purchaseTxRef.id, referral.uid, referral.position, uid, selectedProduct.name,
              priceDetails.basePrice, priceDetails.finalPrice, referral.share, override, paid, activePolicy, purchaseTime);
          } else {
            const rate = override ?? (paid ? paidCommissionRate : freeCommissionRate);
            const amount = priceDetails.basePrice * (rate / 100) * referral.share;
            if (amount === 0) continue;
            queueWallet(adminDb.collection('wallets').doc(referral.uid), { balance: (referral.wallet.data()?.balance || 0) + amount });
            transaction.set(adminDb.collection('transactions').doc(), {
              user: referral.uid, amount, date: FieldValue.serverTimestamp(),
              ibaCommissionRate: rate, ibaCommissionShare: referral.share,
              purchaseTransactionId: purchaseTxRef.id,
              description: `Commission from student purchase (${referral.position}, ${referral.share * 100}% share, ${rate}% rate)`,
              status: 'Completed', type: 'deposit',
            });
          }
        }
      }

      // Handle Student Entitlements (Activation Codes & ReferBolt Subscriptions)
      if (productType === 'mock') {
        const mockItem = selectedProduct as MockTestPackage;
        activationCode = `PROD-${randomBytes(16).toString('hex').toUpperCase()}`;
        const expiresAt = new Date(period!.expiresAt);
        transaction.create(adminDb.collection('studentActivationClaims').doc(activationClaimId(uid, activationCode)), {
          parentId: uid, status: 'AVAILABLE', purchaseTransactionId: purchaseTxRef.id,
          productId: mockItem.months === 12 ? 'mock-arena-annual' : `mock-arena-${mockItem.months}-month`,
          startsAt: purchaseTime, expiresAt, durationMonths: period!.durationMonths,
          accessType: priceDetails.finalPrice > 0 ? 'PAID_SUBSCRIPTION' : 'ADMIN_COMPLIMENTARY',
          createdAt: FieldValue.serverTimestamp(),
        });
        const activationCodesRef = adminDb.collection('activationCodes').doc(uid);
        transaction.set(activationCodesRef, { codes: FieldValue.arrayUnion(activationCode) }, { merge: true });

        if (mockItem.grantFreeReferbolt || storeConfig.referboltSettings?.freeAccessWithMockTest) {
          const studentReferralCode = walletDoc.data()?.referralCode || `REF${uid.slice(0, 6).toUpperCase()}`;
          transaction.set(adminDb.collection('referbolt').doc(uid), { isSubscribed: true, referralCode: studentReferralCode }, { merge: true });
        }

        // Grant free AI tools based on freeAiMonths
        const freeAiMonths = mockItem.freeAiMonths || 0;
        if (freeAiMonths > 0) {
          const now = purchaseTime;
          
          let currentDoubtExpiry = now;
          let currentNotesExpiry = now;
          
          if (aiAccessDoc.exists) {
            const data = aiAccessDoc.data() as any;
            if (data.doubtSolverExpiresAt) {
              const d = data.doubtSolverExpiresAt.toDate ? data.doubtSolverExpiresAt.toDate() : new Date(data.doubtSolverExpiresAt);
              if (d > now) currentDoubtExpiry = d;
            }
            if (data.notesGeneratorExpiresAt) {
              const d = data.notesGeneratorExpiresAt.toDate ? data.notesGeneratorExpiresAt.toDate() : new Date(data.notesGeneratorExpiresAt);
              if (d > now) currentNotesExpiry = d;
            }
          }
          
          const newDoubtExpiry = calendarMonthsFrom(currentDoubtExpiry, freeAiMonths);
          const newNotesExpiry = calendarMonthsFrom(currentNotesExpiry, freeAiMonths);
          
          transaction.set(aiAccessRef, { 
            doubtSolverExpiresAt: newDoubtExpiry, 
            notesGeneratorExpiresAt: newNotesExpiry 
          }, { merge: true });
        }

        // Save referred user to clients collection for IBA tracking
        if (priceDetails.ibaUid) {
          const clientRef = adminDb.collection('clients').doc();
          transaction.set(clientRef, {
            name: userName,
            type: "Direct",
            product: selectedProduct.name,
            purchaseDate: period!.startsAt,
            validity: period!.expiresAt,
            referrerId: priceDetails.ibaUid
          });
        }

        if (priceDetails.ibaUid2) {
          const clientRef2 = adminDb.collection('clients').doc();
          transaction.set(clientRef2, {
            name: userName,
            type: "Direct",
            product: selectedProduct.name,
            purchaseDate: period!.startsAt,
            validity: period!.expiresAt,
            referrerId: priceDetails.ibaUid2
          });
        }
      } else if (productType === 'referbolt') {
        const studentReferralCode = walletDoc.data()?.referralCode || `REF${uid.slice(0, 6).toUpperCase()}`;
        transaction.set(adminDb.collection('referbolt').doc(uid), { isSubscribed: true, referralCode: studentReferralCode }, { merge: true });
      } else if (productType === 'ai_tool') {
        const now = new Date();
        if (productId === 'ai_doubt') {
          let currentExpiry = now;
          if (aiAccessDoc.exists) {
            const data = aiAccessDoc.data() as any;
            if (data.doubtSolverExpiresAt) {
              const d = data.doubtSolverExpiresAt.toDate ? data.doubtSolverExpiresAt.toDate() : new Date(data.doubtSolverExpiresAt);
              if (d > now) currentExpiry = d;
            }
          }
          const newExpiry = new Date(currentExpiry.getTime() + 30 * 24 * 60 * 60 * 1000);
          transaction.set(aiAccessRef, { doubtSolverExpiresAt: newExpiry }, { merge: true });
        } else if (productId === 'ai_notes') {
          let currentExpiry = now;
          if (aiAccessDoc.exists) {
            const data = aiAccessDoc.data() as any;
            if (data.notesGeneratorExpiresAt) {
              const d = data.notesGeneratorExpiresAt.toDate ? data.notesGeneratorExpiresAt.toDate() : new Date(data.notesGeneratorExpiresAt);
              if (d > now) currentExpiry = d;
            }
          }
          const newExpiry = new Date(currentExpiry.getTime() + 30 * 24 * 60 * 60 * 1000);
          transaction.set(aiAccessRef, { notesGeneratorExpiresAt: newExpiry }, { merge: true });
        }
      }

      if (creditReward && rewardWalletRef && rewardUid) {
        const buyerBalance = walletWrites.get(uid)?.data.balance ?? currentBalance - priceDetails.finalPrice;
        queueWallet(studentWalletRef,{balance:buyerBalance + 5});
        const referrerBalance = walletWrites.get(rewardUid)?.data.balance ?? rewardWallet?.data()?.balance ?? 0;
        queueWallet(rewardWalletRef,{balance:referrerBalance + 5});
        transaction.create(rewardRef,{buyerUid:uid,referrerUid:rewardUid,purchaseTransactionId:purchaseTxRef.id,amountEach:5,createdAt:FieldValue.serverTimestamp(),status:'CREDITED'});
        transaction.set(buyerUserRef,{referralRewardStatus:'CREDITED'},{merge:true});
        for (const [recipient,kind] of [[uid,'Welcome Bonus'],[rewardUid,'Referral Bonus']]) {
          transaction.create(adminDb.collection('transactions').doc(`referral_${uid}_${recipient}`),{user:recipient,amount:5,type:kind,status:'Completed',description:'First paid Mock Test subscription referral reward',date:FieldValue.serverTimestamp(),purchaseTransactionId:purchaseTxRef.id});
          transaction.create(adminDb.collection('notifications').doc(),{userId:recipient,type:'referral_reward',message:'₹5 referral reward credited after the first paid Mock Test subscription.',status:'unread',timestamp:FieldValue.serverTimestamp(),actionUrl:'/wallet'});
        }
        transaction.create(adminDb.collection('adminAuditLogs').doc(),{action:'REFERRAL_REWARD_CREDITED',actorUid:uid,buyerUid:uid,referrerUid:rewardUid,amountEach:5,purchaseTransactionId:purchaseTxRef.id,createdAt:FieldValue.serverTimestamp()});
      }
      // Existing premium ReferBolt cycle rules now advance only on qualified paid referrals.
      if (advanceReferBolt && rewardUid && rewardWalletRef && referrerReferboltDoc) {
        const referrerId = rewardUid, referrerWalletRef = rewardWalletRef;
        const referrerReferboltRef = adminDb.collection('referbolt').doc(referrerId);
        const referrerBalance = walletWrites.get(referrerId)?.data.balance ?? rewardWallet?.data()?.balance ?? 0;
        const referralBonus = 0, name = userName; // Any ordinary reward is already in walletWrites.
        if (referrerReferboltDoc.exists) {
                    const rData = referrerReferboltDoc.data() || {};
                    if (rData.isSubscribed === true) {
                      const currentProgress = rData.cycleProgress || 0;
                      const goal = rData.cycleGoal || 3;
                      const newProgress = currentProgress + 1;
        
                      const updatedReferbolt: any = {
                        totalReferrals: (rData.totalReferrals || 0) + 1,
                        referralHistory: FieldValue.arrayUnion({
                          id: uid,
                          name: name,
                          date: new Date().toISOString(),
                          commission: creditReward ? 5 : 0
                        })
                      };
        
                      if (newProgress >= goal) {
                        // Cycle completed! Reset progress and increment completed cycles
                        updatedReferbolt.cycleProgress = 0;
                        const completedCycles = (rData.cyclesCompleted || 0) + 1;
                        updatedReferbolt.cyclesCompleted = completedCycles;
        
                        const isNoCommissionRound = completedCycles % 4 === 0;
                        const ibaBonus = isNoCommissionRound ? 0 : (storeConfig.referboltSettings?.ibaBonusCommission || 5);
                        updatedReferbolt.totalCommissions = (rData.totalCommissions || 0) + ibaBonus;
        
                        const referboltSub = storeConfig.referboltSubscription || { price: 100, gstRate: 18 };
                        const subPrice = referboltSub.price || 100;
                        const subGstRate = referboltSub.gstRate || 0;
                        const rejoiningFee = subPrice + (subPrice * (subGstRate / 100));
        
                        if (isNoCommissionRound && referrerBalance >= rejoiningFee) {
                          // Rule 2: User must purchase the ticket for every 4th round (rejoining fee for 5th/next round paid from wallet)
                          // Even if autoRenew is false, they are forced to purchase and pay from wallet.
                          queueWallet(referrerWalletRef, { balance: referrerBalance + referralBonus - rejoiningFee });
        
                          // Keep subscribed for the next round
                          updatedReferbolt.isSubscribed = true;
        
                          // User transaction logs: Debit for auto-renewal fee (ticket fee)
                          const renewTxRef = adminDb.collection('transactions').doc();
                          transaction.set(renewTxRef, {
                            user: referrerId,
                            amount: -rejoiningFee,
                            date: FieldValue.serverTimestamp(),
                            description: `ReferBolt Ticket Purchase for Round ${completedCycles + 1}`,
                            status: "Completed",
                            type: "Purchase"
                          });
        
                          // Route rejoining fee to Head Admin wallet
                          if (adminUid) {
                            const adminWalletRef = adminDb.collection('wallets').doc(adminUid);
                            // Admin wallet snapshot was read before all writes.
                            const adminCurrentBalance = walletWrites.get(adminUid)?.data.balance ?? (adminWalletDoc?.data()?.balance || 0);
        
                            queueWallet(adminWalletRef, {
                              balance: adminCurrentBalance + rejoiningFee,
                              coins: adminWalletDoc?.exists ? (adminWalletDoc.data()?.coins || 0) : 0,
                              referralCode: adminWalletDoc?.exists ? (adminWalletDoc.data()?.referralCode || 'HEADADMIN') : 'HEADADMIN'
                            }, { merge: true });
        
                            const adminRevenueTxRef = adminDb.collection('transactions').doc();
                            transaction.set(adminRevenueTxRef, {
                              user: adminUid,
                              amount: rejoiningFee,
                              date: FieldValue.serverTimestamp(),
                              description: `Revenue: ReferBolt Ticket Purchase for user ${referrerId} (Round ${completedCycles + 1})`,
                              status: 'Completed',
                              type: 'deposit'
                            });
                          }
                        } else {
                          // Standard round (1, 2, 3, 5, 6, 7...)
                          if (rData.autoRenew === true && referrerBalance + ibaBonus >= rejoiningFee) {
                            // Credit cycle bonus & deduct rejoining fee
                            queueWallet(referrerWalletRef, { balance: referrerBalance + referralBonus + ibaBonus - rejoiningFee });
        
                            // Keep subscribed
                            updatedReferbolt.isSubscribed = true;
        
                            // User transaction logs: Credit for cycle bonus, Debit for auto-renewal fee
                            const cycleTxRef = adminDb.collection('transactions').doc();
                            transaction.set(cycleTxRef, {
                              user: referrerId,
                              amount: ibaBonus,
                              date: FieldValue.serverTimestamp(),
                              description: "ReferBolt Success Cycle Bonus",
                              status: "Completed",
                              type: "Commission"
                            });
        
                            const renewTxRef = adminDb.collection('transactions').doc();
                            transaction.set(renewTxRef, {
                              user: referrerId,
                              amount: -rejoiningFee,
                              date: FieldValue.serverTimestamp(),
                              description: "ReferBolt Auto-Renewal Subscription Fee",
                              status: "Completed",
                              type: "Purchase"
                            });
        
                            // Route rejoining fee to Head Admin wallet
                            if (adminUid) {
                              const adminWalletRef = adminDb.collection('wallets').doc(adminUid);
                              // Admin wallet snapshot was read before all writes.
                              const adminCurrentBalance = walletWrites.get(adminUid)?.data.balance ?? (adminWalletDoc?.data()?.balance || 0);
        
                              queueWallet(adminWalletRef, {
                                balance: adminCurrentBalance + rejoiningFee,
                                coins: adminWalletDoc?.exists ? (adminWalletDoc.data()?.coins || 0) : 0,
                                referralCode: adminWalletDoc?.exists ? (adminWalletDoc.data()?.referralCode || 'HEADADMIN') : 'HEADADMIN'
                              }, { merge: true });
        
                              const adminRevenueTxRef = adminDb.collection('transactions').doc();
                              transaction.set(adminRevenueTxRef, {
                                user: adminUid,
                                amount: rejoiningFee,
                                date: FieldValue.serverTimestamp(),
                                description: `Revenue: ReferBolt Auto-Renewal for user ${referrerId}`,
                                status: 'Completed',
                                type: 'deposit'
                              });
                            }
                          } else {
                            // Auto-renew disabled: unsubscribe the user since cycle has completed
                            updatedReferbolt.isSubscribed = false;
        
                            // Credit cycle bonus only
                            queueWallet(referrerWalletRef, { balance: referrerBalance + referralBonus + ibaBonus });
        
                            // User transaction logs: Credit for cycle bonus
                            const cycleTxRef = adminDb.collection('transactions').doc();
                            transaction.set(cycleTxRef, {
                              user: referrerId,
                              amount: ibaBonus,
                              date: FieldValue.serverTimestamp(),
                              description: "ReferBolt Success Cycle Bonus",
                              status: "Completed",
                              type: "Commission"
                            });
                          }
                        }
                      } else {
                        updatedReferbolt.cycleProgress = newProgress;
                      }
        
                      transaction.update(referrerReferboltRef, updatedReferbolt);
                    }
                  }
      }
      for (const entry of walletWrites.values()) transaction.set(entry.ref,entry.data,{merge:true});

      if (requestRef) {
        transaction.create(requestRef, {
          uid, purchaseTransactionId: purchaseTxRef.id, invoiceNumber: invoiceNum,
          createdAt: FieldValue.serverTimestamp(), status: 'COMPLETED'
        });
      }
    });

    return NextResponse.json({ 
      success: true, 
      invoice: invoiceData, 
      activationCode: productType === 'mock' ? activationCode : undefined 
    });
  } catch (error: any) {
    console.error('Purchase processing failed:', error);
    return NextResponse.json({ error: error.message || 'Purchase processing failed.' }, { status: 500 });
  }
}

function createPolicySale(
  transaction: FirebaseFirestore.Transaction,
  purchaseTransactionId: string,
  ibaUid: string,
  referralPosition: 'PRIMARY' | 'SECONDARY',
  buyerUid: string,
  productName: string,
  baseAmount: number,
  paidAmount: number,
  splitFactor: number,
  rateOverride: number | null,
  paidActive: boolean,
  policy: IbaRemunerationPolicy,
  soldAt: Date,
) {
  const week = getIndiaWeekRange(soldAt);
  const eligible = !policy.paidActiveIbaRequired || paidActive;
  const saleRef = adminDb.collection('ibaSales').doc(`${purchaseTransactionId}_${referralPosition.toLowerCase()}`);
  transaction.create(saleRef, {
    purchaseTransactionId, ibaUid, buyerUid, referralPosition, productName,
    baseAmount, paidAmount, splitFactor, rateOverride, soldAt: FieldValue.serverTimestamp(),
    weekStart: week.start, weekEndExclusive: week.endExclusive,
    status: 'COMPLETED', duplicate: false, eligible,
    ineligibilityReason: eligible ? null : 'PAID_ACTIVE_IBA_REQUIRED',
    policyId: policy.id, policyVersion: policy.version,
    policySnapshot: {
      weeklySalesTarget: policy.weeklySalesTarget,
      minimumAchievementPercentage: policy.minimumAchievementPercentage,
      standardCommissionPercentage: policy.standardCommissionPercentage,
      reducedCommissionPercentage: policy.reducedCommissionPercentage,
      payoutFrequency: policy.payoutFrequency,
    },
    calculationStatus: 'PENDING_WEEKLY_REVIEW',
    createdAt: FieldValue.serverTimestamp(),
  });
}
