/**
 * AR Products - Central Configuration
 *
 * Testing / Phase 1: provider = "gas" (Google Sheets + Drive via Apps Script).
 * Paid Hosting Migration: switch provider = "rest" and set restApiUrl.
 */
window.AR_CONFIG = {
  provider: "gas",
  gasUrl: "https://script.google.com/macros/s/AKfycbx9yi1NugWN0WhV3Rlfgw-Te3ymvyCENGSau0W-pZNLmia-1hOgY1mArFl6DCqGIi_C/exec",
  restApiUrl: "https://api.yourdomain.com/v1",
  defaultBrandName: "AR Products",
  defaultCurrency: "PKR"
};
