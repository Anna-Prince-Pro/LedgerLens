export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface ExtractedField<T> {
  value: T | null;
  confidence: ConfidenceLevel;
}

export interface LineItem {
  description: string;
  amount: number | null;
}

export type ReceiptFlagType =
  | 'duplicate'
  | 'unreadable'
  | 'missing_field'
  | 'math_mismatch'
  | 'policy_violation';

export type ReceiptFlagSeverity = 'error' | 'warning';

export interface ReceiptFlag {
  type: ReceiptFlagType;
  message: string;
  severity: ReceiptFlagSeverity;
}

export type ReceiptStatus = 'processing' | 'ready' | 'error';

export interface Receipt {
  id: string;
  fileName: string;
  fileHash: string;
  fileType: string;
  fileDataUrl: string;
  uploadedAt: string;
  status: ReceiptStatus;
  isUnreadable: boolean;
  merchant: ExtractedField<string>;
  date: ExtractedField<string>;
  total: ExtractedField<number>;
  tax: ExtractedField<number>;
  currency: ExtractedField<string>;
  category: ExtractedField<string>;
  language: string;
  lineItems: LineItem[];
  convertedTotal: number | null;
  exchangeRate: number | null;
  exchangeRateDate: string | null;
  paidBy: string;
  flags: ReceiptFlag[];
  containsAlcohol?: boolean;
  notes?: string;
}

export interface ExtractionResponse {
  merchant: ExtractedField<string>;
  date: ExtractedField<string>;
  total: ExtractedField<number>;
  tax: ExtractedField<number>;
  currency: ExtractedField<string>;
  category: ExtractedField<string>;
  language: string;
  lineItems: LineItem[];
  containsAlcohol: boolean;
  isUnreadable: boolean;
}

export interface PolicyRule {
  maxMealAmount: number | null;
  blockAlcohol: boolean;
  maxSingleExpense: number | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citedReceiptIds?: string[];
}

export type SupportedCurrency =
  | 'USD'
  | 'EUR'
  | 'INR'
  | 'GBP'
  | 'JPY'
  | 'CAD'
  | 'AUD';

export type WorkspaceTab = 'receipts' | 'analytics' | 'split' | 'policy';
