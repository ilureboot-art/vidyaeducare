
'use client';

export type MockTestPackage = {
    name: string;
    price: number;
    months: number;
    bestValue: boolean;
    gstRate: number;
    hsnSacCode: string;
    baseDiscount: number;
    referralDiscount: number;
    specialDiscount: number;
    grantFreeReferbolt: boolean;
    freeAiMonths: number;
};

export type ReferboltSubscription = {
    name: string;
    price: number;
    description: string;
    ticketBonus: number;
    gstRate: number;
    hsnSacCode: string;
};

export type ReferboltSettings = {
    freeAccessWithMockTest: boolean;
    ibaBonusCommission: number;
};

export type RecommendationSettings = {
    additionalDiscount: number;
    windowDays: number;
    requiredCount: number;
};

export type GameSettings = {
    maxAttempts: number;
    welcomeBonus: number;
    welcomeCoins: number;
    rewards: number[];
};

export type StoreConfig = {
    packages: any[];
    mockTestPackages: MockTestPackage[];
    referboltSubscription: ReferboltSubscription;
    referralBonus: number;
    gameSettings: GameSettings;
    referboltSettings: ReferboltSettings;
    recommendationSettings: RecommendationSettings;
    autoApproveDeposits: boolean;
    ibaCommissionRate: number;
    freeIbaCommissionRate?: number;
    ibaPrimarySplitPercentage?: number;
    aiDoubtSolverPrice: number;
    aiNotesGeneratorPrice: number;
    grantFreeAiToolsWithMockArena: boolean;
    freeTrialDays?: number;
    defaultMockTestLimit?: number;
    companyName?: string;
    companyGstin?: string;
    companyAddress?: string;
    monthlyFirstRankerReward?: number;
    promotionalMessage?: string;
    referralShareMessage?: string;
    ibaShareMessage?: string;
};

export const defaultStoreConfig: StoreConfig = {
    packages: [],
    freeTrialDays: 30,
    defaultMockTestLimit: 3,
    
    mockTestPackages: [
        { 
            name: "Mock Arena (Mock test) - 1 year subcription", 
            price: 7700, 
            months: 12, 
            bestValue: true, 
            gstRate: 18, 
            hsnSacCode: '999294',
            baseDiscount: 5,
            referralDiscount: 10,
            specialDiscount: 0,
            grantFreeReferbolt: true,
            freeAiMonths: 1
        },
        { 
            name: "Mock Arena (Mock test) - 6 month subcription", 
            price: 3850, 
            months: 6, 
            bestValue: false, 
            gstRate: 18, 
            hsnSacCode: '999294',
            baseDiscount: 5,
            referralDiscount: 10,
            specialDiscount: 0,
            grantFreeReferbolt: true,
            freeAiMonths: 1
        },
    ],

    referboltSubscription: {
        name: "ReferBolt",
        price: 100,
        description: "Activate multi-level referral network access.",
        ticketBonus: 0,
        gstRate: 18,
        hsnSacCode: '998314',
    },

    referralBonus: 5,
    
    gameSettings: {
        maxAttempts: 0,
        welcomeBonus: 0,
        welcomeCoins: 50,
        rewards: [],
    },
    
    referboltSettings: {
        freeAccessWithMockTest: true,
        ibaBonusCommission: 5,
    },

    recommendationSettings: {
        additionalDiscount: 5,
        windowDays: 30,
        requiredCount: 2
    },

    autoApproveDeposits: false,
    ibaCommissionRate: 10, // Fixed at 10% as requested
    freeIbaCommissionRate: 5,
    ibaPrimarySplitPercentage: 50,
    aiDoubtSolverPrice: 750,
    aiNotesGeneratorPrice: 750,
    grantFreeAiToolsWithMockArena: false,
    companyName: "Vidya EduCare Private Ltd.",
    companyGstin: "27AACCV1234F1Z5",
    companyAddress: "Mumbai, Maharashtra, India",
    monthlyFirstRankerReward: 0,
    promotionalMessage: `Vidya EduCare — academic practice and AI learning. Planned V12.1: Marathi and Hindi free; other applicable subjects paid. New benefits subject to verified rollout. {share_url}\nFAQ: {faq_url}`,
    referralShareMessage: `Explore Vidya EduCare academic learning. Referral code: {referral_code}\n{share_url}\nFAQ: {faq_url}`,
    ibaShareMessage: `Explore the Vidya EduCare IBA programme. Commission eligibility and rates are subject to applicable terms. IBA code: {referral_code}\n{share_url}\nFAQ: {faq_url}`
};

