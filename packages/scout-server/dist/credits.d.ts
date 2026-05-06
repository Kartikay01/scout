export declare const OUT_OF_CREDIT_CODE = 402;
export interface CreditCheck {
    allowed: boolean;
    remaining: number;
}
export declare function checkCredits(userId: string): CreditCheck;
