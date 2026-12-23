declare module "sslcommerz-lts" {
  interface SslcommerzInitResponse {
    status?: string;
    failedreason?: string;
    GatewayPageURL?: string;
    [key: string]: unknown;
  }

  interface SslcommerzValidationResponse {
    status?: string;
    tran_id?: string;
    val_id?: string;
    amount?: string | number;
    currency?: string;
    bank_tran_id?: string;
    [key: string]: unknown;
  }

  export default class SSLCommerzPayment {
    constructor(storeId: string, storePassword: string, live?: boolean);
    init(data: Record<string, unknown>): Promise<SslcommerzInitResponse | string | unknown>;
    validate(data: { val_id: string }): Promise<SslcommerzValidationResponse | string | unknown>;
  }
}
