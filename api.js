/**
 * AR Products - Backend API Adapter
 *
 * Single interface for store reads, writes, auth, orders, and Drive image uploads.
 */
window.AR_API = (function () {
  function getConfig() {
    return window.AR_CONFIG || { provider: "gas", gasUrl: "", restApiUrl: "" };
  }

  async function gasGet(action) {
    const { gasUrl } = getConfig();
    if (!gasUrl) throw new Error("Missing gasUrl in config.js");
    const url = `${gasUrl}?action=${encodeURIComponent(action)}&t=${Date.now()}`;
    const res = await fetch(url, { method: "GET", cache: "no-store" });
    if (!res.ok) throw new Error(`GET ${action} failed (${res.status})`);
    return res.json();
  }

  async function gasPost(payload) {
    const { gasUrl } = getConfig();
    if (!gasUrl) throw new Error("Missing gasUrl in config.js");
    const res = await fetch(gasUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`POST ${payload.action} failed (${res.status})`);
    return res.json();
  }

  async function restRequest(method, action, body) {
    const { restApiUrl } = getConfig();
    if (!restApiUrl) throw new Error("Missing restApiUrl in config.js");
    const base = restApiUrl.replace(/\/+$/, "");
    const res = await fetch(`${base}/${action}`, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(method === "GET" ? {} : { body: JSON.stringify(body || {}) })
    });
    if (!res.ok) throw new Error(`REST ${action} failed (${res.status})`);
    return res.json();
  }

  function call(method, action, body) {
    const { provider } = getConfig();
    if (provider === "rest") return restRequest(method, action, body);
    return method === "GET" ? gasGet(action) : gasPost({ action, ...(body || {}) });
  }

  return {
    getStore: () => call("GET", "store"),
    getMedia: () => call("GET", "media"),
    uploadImage: (dataUrl, fileName) => call("POST", "upload_image", { dataUrl, fileName }),
    sendOtp: (email, otp, name) => call("POST", "send_otp", { email, otp, name }),
    login: (email, password) => call("POST", "login", { email, password }),
    register: (user) => call("POST", "register", { user }),
    saveProducts: (products) => call("POST", "save_products", { products }),
    saveCategories: (categories) => call("POST", "save_categories", { categories }),
    savePromotions: (promotions) => call("POST", "save_promotions", { promotions }),
    saveReviews: (reviews) => call("POST", "save_reviews", { reviews }),
    saveSettings: (settings) => call("POST", "save_settings", { settings }),
    toggleUserActive: (userId) => call("POST", "toggle_user_active", { userId }),
    placeOrder: (order) => call("POST", "place_order", { order }),
    updateOrderStatus: (orderId, status) => call("POST", "update_order_status", { orderId, status }),
    backupStore: () => call("POST", "backup_store"),
    restoreStore: (backup) => call("POST", "restore_store", { backup }),
    resetStore: () => call("POST", "reset_store")
  };
})();
