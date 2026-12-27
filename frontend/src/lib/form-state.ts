/** What a server action tells the form that called it. */
export interface FormState { error?: string; message?: string; fields?: Record<string, string> }
