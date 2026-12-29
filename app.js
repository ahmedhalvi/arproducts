/**
 * AR Products - Storefront & Admin Application (app.js)
 * Complete single-file storefront, cart/checkout, auth/profile, and admin/superuser panel.
 */
(function () {
  "use strict";

  const SESSION_KEY = "ar_products_session_v3";

  const DEFAULT_SETTINGS = {
    brandName: (window.AR_CONFIG && window.AR_CONFIG.defaultBrandName) || "AR Products",
    logoUrl: "./assets/logo.png",
    heroSubtitle: "Handcrafted organic remedies, freshly ground aromatic masalas, traditional homemade achaar, and ready-to-cook frozen delicacies delivered straight to your doorstep.",
    email: "orders@arproducts.pk",
    whatsapp: "923001234567",
    address: "Shop 14, Organic Market, Karachi, Pakistan",
    deliveryCharges: 250,
    freeDeliveryThreshold: 5000,
    aboutEyebrow: "Why Choose Us",
    aboutHeading: "Crafted With Tradition & Care",
    aboutCards: [
      { title: "Cold-Pressed & Pure", description: "Extracted without harsh solvents to keep natural nutrients, aroma, and potency intact." },
      { title: "Small-Batch Freshness", description: "Spices are ground in small batches and pickles are cured traditionally for authentic taste." },
      { title: "Nationwide Delivery", description: "Carefully sealed packaging with Cash on Delivery and direct WhatsApp order support." }
    ],
    social: {
      facebook: { enabled: true, url: "https://facebook.com" },
      instagram: { enabled: true, url: "https://instagram.com" },
      tiktok: { enabled: true, url: "https://tiktok.com" }
    }
  };

  const state = {
    settings: structuredClone(DEFAULT_SETTINGS),
    categories: [],
    products: [],
    promotions: [],
    reviews: [],
    users: [],
    orders: [],
    cart: [],
    currentUser: null,
    isAdmin: false,
    isSuperUser: false,
    activeCategory: "All",
    searchQuery: "",
    adminTab: "products",
    editingProductId: null,
    editingCategoryId: null,
    editingPromotionId: null,
    draftProductVariants: [],
    modalProductId: null,
    modalVariationIdx: 0,
    modalQty: 1,
    cartView: "cart",
    lastOrder: null,
    authTab: "login",
    userOrderFilter: "All",
    selectedAvatar: "🌿",
    captchaA: 4,
    captchaB: 5,
    otpSentCode: "",
    authAfterAction: null,
    checkoutCoords: { lat: 24.8138, lng: 67.0299 },
    leafletMap: null,
    leafletMarker: null,
    pendingDeleteCallback: null,
    drivePickerTargetInputId: null,
    isLoadingStore: true,
    isSyncing: false,
    reviewsPage: 0
  };

  function escapeHTML(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatPKR(amount) {
    return "Rs. " + Number(amount || 0).toLocaleString("en-PK");
  }

  function formatDisplayDate(rawDate) {
    if (!rawDate) return "—";
    const parsed = new Date(rawDate);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    }
    return String(rawDate).slice(0, 16);
  }

  function getDiscountPercent(originalPrice, price) {
    const orig = Number(originalPrice) || 0;
    const curr = Number(price) || 0;
    if (orig <= curr || orig <= 0) return 0;
    return Math.round(((orig - curr) / orig) * 100);
  }

  function getVariantStock(v) {
    if (!v || v.stock === undefined || v.stock === null || v.stock === "") return null;
    const n = Number(v.stock);
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
  }

  function showToast(message) {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const el = document.createElement("div");
    el.className = "px-4 py-2.5 rounded-xl bg-brand-950 text-white text-xs font-semibold shadow-lg border border-white/15 animate-fade-in";
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === "function") {
      window.lucide.createIcons();
    }
  }

  function loadSession() {
    try {
      state.cart = [];
      state.currentUser = null;
      state.isAdmin = false;
      state.isSuperUser = false;
      localStorage.removeItem(SESSION_KEY);
    } catch (_) {}
  }

  function saveSession() {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        cart: state.cart,
        currentUser: state.currentUser,
        isAdmin: state.isAdmin,
        isSuperUser: state.isSuperUser
      }));
    } catch (_) {}
  }

  function normalizeOrder(o) {
    if (!o || typeof o !== "object") {
      return {
        id: "ORD-UNKNOWN",
        date: "",
        status: "Pending",
        customer: { fullName: "", phone: "", email: "", city: "", area: "", address: "", notes: "" },
        items: [],
        freeGifts: [],
        subtotal: 0,
        bulkDiscount: 0,
        delivery: 0,
        total: 0
      };
    }
    const safeJson = (val, fallback) => {
      if (Array.isArray(val) || (val && typeof val === "object")) return val;
      if (typeof val !== "string" || !val.trim()) return fallback;
      try { return JSON.parse(val); } catch (_) { return fallback; }
    };
    const customer = safeJson(o.customer ?? o.customerJson, {});
    const items = safeJson(o.items ?? o.itemsJson, []);
    const freeGifts = safeJson(o.freeGifts ?? o.freeGiftsJson, []);
    const rawId = String(o.id ?? o.orderId ?? o.OrderId ?? o.order_id ?? "").trim();
    return {
      id: rawId || "ORD-UNKNOWN",
      date: String(o.date ?? o.Date ?? ""),
      status: String(o.status ?? o.Status ?? "Pending"),
      customer: {
        fullName: customer.fullName || customer.name || "",
        phone: customer.phone || "",
        email: customer.email || "",
        city: customer.city || "",
        area: customer.area || "",
        address: customer.address || "",
        notes: customer.notes || ""
      },
      items: Array.isArray(items) ? items : [],
      freeGifts: Array.isArray(freeGifts) ? freeGifts : [],
      subtotal: Number(o.subtotal ?? o.Subtotal) || 0,
      bulkDiscount: Number(o.bulkDiscount ?? o.BulkDiscount) || 0,
      delivery: Number(o.delivery ?? o.Delivery) || 0,
      total: Number(o.total ?? o.Total) || 0
    };
  }

  function applyStorePayload(store) {
    if (!store || typeof store !== "object") return;
    if (store.settings && Object.keys(store.settings).length) {
      state.settings = {
        ...DEFAULT_SETTINGS,
        ...store.settings,
        aboutCards: Array.isArray(store.settings.aboutCards) && store.settings.aboutCards.length
          ? store.settings.aboutCards
          : DEFAULT_SETTINGS.aboutCards,
        social: {
          ...DEFAULT_SETTINGS.social,
          ...(store.settings.social || {})
        }
      };
    }
    if (Array.isArray(store.categories)) state.categories = store.categories;
    if (Array.isArray(store.products)) state.products = store.products;
    if (Array.isArray(store.promotions)) state.promotions = store.promotions;
    if (Array.isArray(store.reviews)) state.reviews = store.reviews;
    if (Array.isArray(store.orders)) {
      const seen = new Set();
      state.orders = store.orders
        .map(normalizeOrder)
        .filter((o) => {
          const key = String(o.id || "").trim();
          if (!key || key === "ORD-UNKNOWN") {
            return Number(o.total) > 0 || (o.items && o.items.length > 0) || Boolean(o.customer?.fullName);
          }
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map((o, idx) => (o.id === "ORD-UNKNOWN" ? { ...o, id: `ORD-ROW-${idx + 1}` } : o));
    }
    if (Array.isArray(store.users)) state.users = store.users;
  }

  async function hydrateFromBackend() {
    state.isLoadingStore = true;
    renderProducts();
    try {
      if (!window.AR_API) throw new Error("AR_API not loaded");
      const res = await window.AR_API.getStore();
      if (res && res.ok && res.store) {
        applyStorePayload(res.store);
      } else if (res && res.error) {
        showToast("Backend notice: " + res.error);
      }
    } catch (err) {
      console.warn("Store hydration failed:", err);
      showToast("Could not load Google Sheet store. Check Apps Script deployment.");
    } finally {
      state.isLoadingStore = false;
      renderAll();
      const adminModal = document.getElementById("admin-modal");
      if (adminModal && adminModal.classList.contains("flex")) {
        updateAdminBadges();
        switchAdminTab(state.adminTab || "products");
      }
    }
  }

  function openConfirmModal(message, onConfirm) {
    state.pendingDeleteCallback = onConfirm;
    const msgEl = document.getElementById("confirm-modal-message");
    const btn = document.getElementById("confirm-modal-yes-btn");
    const modal = document.getElementById("confirm-modal");
    if (msgEl) msgEl.textContent = message || "Are you sure you want to delete this item?";
    if (btn) {
      btn.onclick = () => {
        const cb = state.pendingDeleteCallback;
        closeConfirmModal();
        if (typeof cb === "function") cb();
      };
    }
    if (modal) { modal.classList.remove("hidden"); modal.classList.add("flex"); }
    refreshIcons();
  }

  window.closeConfirmModal = function () {
    state.pendingDeleteCallback = null;
    const modal = document.getElementById("confirm-modal");
    if (modal) { modal.classList.add("hidden"); modal.classList.remove("flex"); }
  };

  function calculateCartTotals() {
    const subtotal = state.cart.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.qty) || 1), 0);
    const totalUnits = state.cart.reduce((sum, item) => sum + (Number(item.qty) || 1), 0);

    const qtyByProduct = {};
    const subtotalByProduct = {};
    state.cart.forEach((item) => {
      const qty = Number(item.qty) || 1;
      qtyByProduct[item.productId] = (qtyByProduct[item.productId] || 0) + qty;
      subtotalByProduct[item.productId] = (subtotalByProduct[item.productId] || 0) + (Number(item.price) || 0) * qty;
    });

    let bulkDiscount = 0;
    state.products.forEach((prod) => {
      const minUnits = Number(prod.bulkMinUnits) || 0;
      const amt = Number(prod.bulkDiscountAmount) || 0;
      const prodQty = qtyByProduct[prod.id] || 0;
      if (minUnits > 0 && amt > 0 && prodQty >= minUnits) {
        const tiers = Math.floor(prodQty / minUnits);
        bulkDiscount += Math.min(subtotalByProduct[prod.id] || 0, tiers * amt);
      }
    });
    bulkDiscount = Math.min(subtotal, bulkDiscount);

    const freeGifts = [];
    (state.promotions || []).forEach((promo) => {
      const buyItem = state.cart.find((i) => i.productId === promo.buyProductId);
      const freeProd = state.products.find((p) => p.id === promo.freeProductId);
      if (buyItem && freeProd && buyItem.qty >= (Number(promo.buyQty) || 1)) {
        const times = Math.floor(buyItem.qty / (Number(promo.buyQty) || 1));
        freeGifts.push({ productName: freeProd.name, qty: times * (Number(promo.freeQty) || 1) });
      }
    });

    const afterDiscount = Math.max(0, subtotal - bulkDiscount);
    const threshold = Number(state.settings.freeDeliveryThreshold) || 0;
    const baseDelivery = Number(state.settings.deliveryCharges) || 0;
    const isFreeDelivery = threshold > 0 && afterDiscount >= threshold;
    const delivery = state.cart.length === 0 || isFreeDelivery ? 0 : baseDelivery;

    return { subtotal, totalUnits, bulkDiscount, freeGifts, delivery, isFreeDelivery, grandTotal: afterDiscount + delivery };
  }

  window.toggleShopDropdown = function (e) {
    e.stopPropagation();
    const menu = document.getElementById("shop-dropdown-menu");
    if (!menu) return;
    const isOpen = menu.classList.contains("visible");
    menu.classList.toggle("visible", !isOpen);
    menu.classList.toggle("invisible", isOpen);
    menu.classList.toggle("opacity-0", isOpen);
    menu.classList.toggle("opacity-100", !isOpen);
    menu.classList.toggle("translate-y-2", isOpen);
    menu.classList.toggle("translate-y-0", !isOpen);
  };

  document.addEventListener("click", () => {
    const menu = document.getElementById("shop-dropdown-menu");
    if (menu && menu.classList.contains("visible")) {
      menu.classList.remove("visible", "opacity-100", "translate-y-0");
      menu.classList.add("invisible", "opacity-0", "translate-y-2");
    }
  });

  window.selectCategory = function (catName, scrollToCatalog) {
    state.activeCategory = catName;
    renderCategoriesUI();
    renderProducts();
    const menu = document.getElementById("shop-dropdown-menu");
    if (menu) {
      menu.classList.remove("visible", "opacity-100", "translate-y-0");
      menu.classList.add("invisible", "opacity-0", "translate-y-2");
    }
    if (scrollToCatalog) {
      document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
    }
  };

  window.handleSearch = function (val) {
    state.searchQuery = String(val || "").trim().toLowerCase();
    renderProducts();
  };

  function updateCartBadge() {
    const el = document.getElementById("cart-badge");
    if (!el) return;
    el.textContent = state.cart.reduce((s, i) => s + (Number(i.qty) || 1), 0);
  }

  function updateAdminBadges() {
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt("admin-categories-count", state.categories.length);
    setTxt("admin-orders-count", state.orders.length);
    setTxt("admin-pending-reviews-count", state.reviews.filter((r) => r.status === "pending").length);
    const visibleUsers = state.isSuperUser ? state.users : state.users.filter((u) => u.role !== "superuser");
    setTxt("admin-users-count", visibleUsers.length);
  }

  function renderHeaderAndFooter() {
    const s = state.settings;
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt("header-brand-name", s.brandName);
    setTxt("footer-brand-name", s.brandName);
    setTxt("footer-copy-brand", s.brandName);
    setTxt("footer-whatsapp", "+" + s.whatsapp);
    const floatWa = document.getElementById("floating-whatsapp-btn");
    if (floatWa) {
      const cleanWa = String(s.whatsapp || "923001234567").replace(/\D/g, "");
      floatWa.href = `https://wa.me/${cleanWa}?text=${encodeURIComponent(`Assalam-o-Alaikum ${s.brandName}, I have a question about your products.`)}`;
    }
    setTxt("footer-email", s.email);
    setTxt("footer-address", s.address);
    setTxt("hero-subtitle", s.heroSubtitle);
    setTxt("hero-categories-count", state.categories.length + "+");
    setTxt("about-eyebrow", s.aboutEyebrow);
    setTxt("about-heading", s.aboutHeading);

    const logoContainer = document.getElementById("header-logo-container");
    if (logoContainer) {
      const logoSrc = String(s.logoUrl || "").trim();
      logoContainer.innerHTML = logoSrc
        ? `<img src="${escapeHTML(logoSrc)}" alt="${escapeHTML(s.brandName)}" class="w-full h-full object-contain p-0.5 bg-white" onerror="this.onerror=null; this.replaceWith(Object.assign(document.createElement('span'), {className:'text-xs font-bold text-accent-400', textContent:'AR'}));" />`
        : `<i data-lucide="sprout" class="w-6 h-6"></i>`;
    }

    const aboutGrid = document.getElementById("about-cards-grid");
    if (aboutGrid && Array.isArray(s.aboutCards)) {
      const icons = ["leaf", "award", "truck"];
      aboutGrid.innerHTML = s.aboutCards.map((c, i) => `
        <div class="p-6 rounded-2xl bg-cream border border-stone-200/80">
          <div class="w-12 h-12 rounded-xl bg-brand-900 text-accent-400 flex items-center justify-center mb-4">
            <i data-lucide="${icons[i % icons.length]}" class="w-6 h-6"></i>
          </div>
          <h3 class="font-display text-xl font-bold text-stone-900 mb-2">${escapeHTML(c.title)}</h3>
          <p class="text-sm text-stone-600 leading-relaxed">${escapeHTML(c.description)}</p>
        </div>
      `).join("");
    }

    const accLabel = document.getElementById("header-account-label");
    const logoutBtn = document.getElementById("header-admin-logout-btn");
    if (state.isSuperUser) {
      if (accLabel) accLabel.textContent = "SuperUser Panel";
      logoutBtn?.classList.remove("hidden"); logoutBtn?.classList.add("inline-flex");
    } else if (state.isAdmin) {
      if (accLabel) accLabel.textContent = "Admin Panel";
      logoutBtn?.classList.remove("hidden"); logoutBtn?.classList.add("inline-flex");
    } else if (state.currentUser) {
      if (accLabel) accLabel.textContent = (state.currentUser.name || "Account").split(" ")[0];
      logoutBtn?.classList.add("hidden"); logoutBtn?.classList.remove("inline-flex");
    } else {
      if (accLabel) accLabel.textContent = "Login / Account";
      logoutBtn?.classList.add("hidden"); logoutBtn?.classList.remove("inline-flex");
    }

    const socialEl = document.getElementById("footer-social-icons");
    if (socialEl && s.social) {
      const defs = [
        { key: "facebook", label: "Facebook", svg: `<svg class="w-4 h-4 fill-current" viewBox="0 0 24 24"><path d="M13.5 22v-8.2h2.7l.4-3.2h-3.1V8.5c0-.9.3-1.6 1.6-1.6h1.7V4.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H8v3.2h2.8V22h2.7z"/></svg>` },
        { key: "instagram", label: "Instagram", svg: `<svg class="w-4 h-4 fill-current" viewBox="0 0 24 24"><path d="M7.8 2h8.4A5.8 5.8 0 0 1 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8A5.8 5.8 0 0 1 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2zm-.2 2A3.6 3.6 0 0 0 4 7.6v8.8A3.6 3.6 0 0 0 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6A3.6 3.6 0 0 0 16.4 4H7.6zm9.65 1.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/></svg>` },
        { key: "tiktok", label: "TikTok", svg: `<svg class="w-4 h-4 fill-current" viewBox="0 0 24 24"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.86.13V9.4a6.33 6.33 0 0 0-.86-.06A6.34 6.34 0 0 0 3 15.68a6.34 6.34 0 0 0 10.86 4.48 6.3 6.3 0 0 0 1.86-4.48V8.8a8.26 8.26 0 0 0 4.84 1.56V6.94a4.85 4.85 0 0 1-.97-.25z"/></svg>` }
      ];
      socialEl.innerHTML = defs.filter((d) => s.social[d.key]?.enabled).map((d) => `
        <a href="${escapeHTML(s.social[d.key]?.url || "#")}" target="_blank" rel="noopener noreferrer" aria-label="${d.label}" class="w-9 h-9 rounded-full bg-white/10 hover:bg-accent-600 text-white flex items-center justify-center transition-colors">${d.svg}</a>
      `).join("");
    }
  }

  function renderCategoriesUI() {
    const counts = {};
    const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
    state.products.forEach((p) => {
      const key = norm(p.category);
      counts[key] = (counts[key] || 0) + 1;
    });

    const tabs = document.getElementById("category-tabs");
    if (tabs) {
      const allBtn = `<button type="button" onclick="selectCategory('All', false)" class="px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${state.activeCategory === "All" ? "bg-brand-900 text-white border-brand-900" : "bg-white text-stone-700 border-stone-200 hover:border-brand-700"}">All (${state.products.length})</button>`;
      const catBtns = state.categories.map((c) => `
        <button type="button" onclick="selectCategory('${escapeHTML(c.name)}', false)" class="px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${norm(state.activeCategory) === norm(c.name) ? "bg-brand-900 text-white border-brand-900" : "bg-white text-stone-700 border-stone-200 hover:border-brand-700"}">${escapeHTML(c.icon || "🌿")} ${escapeHTML(c.name)} (${counts[norm(c.name)] || 0})</button>
      `).join("");
      tabs.innerHTML = allBtn + catBtns;
    }

    const heroCards = document.getElementById("hero-category-cards");
    if (heroCards) {
      heroCards.innerHTML = state.categories.slice(0, 4).map((c) => `
        <button type="button" onclick="selectCategory('${escapeHTML(c.name)}', true)" class="text-left p-4 sm:p-5 rounded-2xl bg-white/12 hover:bg-white/20 border border-white/20 backdrop-blur-md transition-all flex flex-col justify-between gap-3">
          <div class="flex items-center justify-between">
            <span class="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-xl overflow-hidden">${c.image ? `<img src="${escapeHTML(c.image)}" alt="" class="w-full h-full object-cover"/>` : escapeHTML(c.icon || "🌿")}</span>
            <span class="w-6 h-6 rounded-full bg-accent-600 text-white text-xs font-bold flex items-center justify-center">${counts[norm(c.name)] || 0}</span>
          </div>
          <div>
            <h3 class="font-display text-lg font-bold text-white leading-snug">${escapeHTML(c.name)}</h3>
            <p class="text-xs text-stone-200/85 line-clamp-2 mt-0.5">${escapeHTML(c.subtitle || "")}</p>
          </div>
        </button>
      `).join("");
    }

    const dropdownItems = document.getElementById("shop-dropdown-items");
    if (dropdownItems) {
      const allItem = `<button type="button" onclick="selectCategory('All', true)" class="w-full px-3 py-2 rounded-xl text-left text-xs font-semibold text-stone-700 hover:bg-brand-50 flex items-center justify-between"><span>All Products</span><span class="text-stone-400">${state.products.length}</span></button>`;
      const catItems = state.categories.map((c) => `
        <button type="button" onclick="selectCategory('${escapeHTML(c.name)}', true)" class="w-full px-3 py-2 rounded-xl text-left text-xs font-semibold text-stone-700 hover:bg-brand-50 flex items-center justify-between"><span>${escapeHTML(c.icon || "🌿")} ${escapeHTML(c.name)}</span><span class="text-stone-400">${counts[norm(c.name)] || 0}</span></button>
      `).join("");
      dropdownItems.innerHTML = allItem + catItems;
    }
  }

  function renderProducts() {
    const grid = document.getElementById("products-grid");
    if (!grid) return;

    if (state.isLoadingStore && state.products.length === 0) {
      grid.innerHTML = `<div class="col-span-full text-center py-14 text-stone-500 text-sm">Loading live catalog from Google Sheets...</div>`;
      return;
    }

    const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
    const filtered = state.products.filter((p) => {
      const catMatch = state.activeCategory === "All" || norm(p.category) === norm(state.activeCategory);
      const q = state.searchQuery;
      const searchMatch = !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || (p.description || "").toLowerCase().includes(q);
      return catMatch && searchMatch;
    });

    if (filtered.length === 0) {
      grid.innerHTML = `<div class="col-span-full text-center py-12 text-stone-500 text-sm">No products match your filter.</div>`;
      return;
    }

    grid.innerHTML = filtered.map((p) => {
      const v = p.variations?.[0] || { label: "Standard", price: 0 };
      const pct = getDiscountPercent(v.originalPrice, v.price);
      const stock = getVariantStock(v);
      const isOut = stock !== null && stock <= 0;
      const bulkMin = Number(p.bulkMinUnits) || 0;
      const bulkAmt = Number(p.bulkDiscountAmount) || 0;
      const hasBulk = bulkMin > 0 && bulkAmt > 0;

      return `
        <article onclick="openProductModal('${p.id}')" class="group bg-white rounded-2xl border border-stone-200/80 overflow-hidden shadow-xs hover:shadow-xl transition-all cursor-pointer flex flex-col">
          <div class="relative aspect-[3/4] bg-stone-100 overflow-hidden">
            <img src="${escapeHTML(p.image)}" alt="${escapeHTML(p.name)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" onerror="this.src='https://placehold.co/600x800/064e3b/fde68a?text=AR+Product'" />
            ${pct > 0 ? `<span class="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-red-600 text-white text-[11px] font-bold shadow">${pct}% OFF</span>` : ""}
            ${hasBulk ? `<span class="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-amber-500 text-brand-950 text-[10px] font-bold shadow">Buy ${bulkMin} Save ${formatPKR(bulkAmt)}</span>` : ""}
            ${isOut ? `<span class="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-stone-900 text-white text-[11px] font-bold shadow">Out of Stock</span>` : ""}
            <span class="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-black/60 text-white text-[11px] font-medium backdrop-blur-xs">${escapeHTML(p.category)}</span>
          </div>
          <div class="p-4 flex-1 flex flex-col justify-between gap-3">
            <div>
              <h3 class="font-display text-lg font-bold text-stone-900 group-hover:text-brand-900 transition-colors line-clamp-1">${escapeHTML(p.name)}</h3>
              <p class="text-xs text-stone-500 line-clamp-2 mt-1">${escapeHTML(p.description || "")}</p>
            </div>
            <div class="flex items-end justify-between pt-2 border-t border-stone-100">
              <div>
                ${pct > 0 ? `<p class="text-[11px] text-stone-400 line-through">${formatPKR(v.originalPrice)} <span class="text-red-600 no-underline font-semibold">- ${pct}% OFF</span></p>` : ""}
                <p class="text-base font-bold text-brand-900">${formatPKR(v.price)} <span class="text-[11px] font-normal text-stone-500">/ ${escapeHTML(v.label)}</span></p>
                ${stock !== null ? `<p class="text-[10px] ${stock > 0 ? "text-emerald-700" : "text-red-600"} font-semibold">${stock > 0 ? `${stock} in stock` : "Sold out"}</p>` : ""}
              </div>
              <div class="flex items-center gap-1.5">
                <button type="button" onclick="event.stopPropagation(); openShareModal('${p.id}')" title="Share product" class="p-1.5 rounded-xl border border-stone-200 bg-stone-50 hover:bg-brand-50 text-stone-700 hover:text-brand-900 transition-colors">
                  <i data-lucide="share-2" class="w-4 h-4"></i>
                </button>
                <button type="button" ${isOut ? "disabled" : ""} onclick="event.stopPropagation(); quickAddProduct('${p.id}')" class="px-3 py-1.5 rounded-xl ${isOut ? "bg-stone-300 text-stone-500 cursor-not-allowed" : "bg-brand-900 hover:bg-brand-800 text-white"} text-xs font-semibold">${isOut ? "Out" : "Add"}</button>
              </div>
            </div>
          </div>
        </article>
      `;
    }).join("");
    refreshIcons();
  }

  function getProductShareData(prod) {
    const v = prod.variations?.[0] || { label: "Standard", price: 0 };
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const shareUrl = `${baseUrl}?product=${encodeURIComponent(prod.id)}`;
    const shareText = `${prod.name} (${v.label}) — ${formatPKR(v.price)}\n${shareUrl}`;
    return { shareUrl, shareText, v };
  }

  window.shareProductNative = async function (productId) {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;
    const { shareUrl, shareText } = getProductShareData(prod);
    if (navigator.share) {
      try {
        const shareData = { title: prod.name, text: shareText, url: shareUrl };
        if (prod.image && navigator.canShare) {
          try {
            const resp = await fetch(prod.image, { mode: "cors" });
            if (resp.ok) {
              const blob = await resp.blob();
              const ext = (blob.type.split("/")[1] || "jpg").split(";")[0];
              const file = new File([blob], `${prod.id}.${ext}`, { type: blob.type || "image/jpeg" });
              if (navigator.canShare({ files: [file] })) shareData.files = [file];
            }
          } catch (_) {}
        }
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }
    copyProductShareLink(productId);
  };

  window.setCartView = function (view) {
    state.cartView = view === "checkout" || view === "confirmation" ? view : "cart";
    renderCartDrawer();
  };

  window.openShareModal = function (productId) {
    const prod = state.products.find((p) => p.id === productId);
    const modal = document.getElementById("share-modal");
    const wrap = document.getElementById("share-modal-content");
    if (!prod || !modal || !wrap) return;
    const { shareUrl, shareText, v } = getProductShareData(prod);
    const waHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    const fbHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}&quote=${encodeURIComponent(shareText)}`;

    wrap.innerHTML = `
      <div class="px-5 py-4 bg-brand-900 text-white flex items-center justify-between">
        <h3 class="font-display text-lg font-bold">Share Product</h3>
        <button type="button" onclick="closeShareModal()" class="p-1.5 rounded-lg hover:bg-white/10"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>
      <div class="p-5 space-y-4">
        <div class="flex gap-3 p-3 rounded-2xl bg-cream border border-stone-200">
          <img src="${escapeHTML(prod.image)}" alt="${escapeHTML(prod.name)}" class="w-16 aspect-[3/4] rounded-xl object-cover bg-stone-100 shrink-0" />
          <div class="min-w-0">
            <p class="font-display font-bold text-sm text-stone-900 line-clamp-2">${escapeHTML(prod.name)}</p>
            <p class="text-xs font-semibold text-brand-900 mt-0.5">${formatPKR(v.price)} / ${escapeHTML(v.label)}</p>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2.5 text-xs font-semibold">
          <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white">WhatsApp</a>
          <a href="${fbHref}" target="_blank" rel="noopener noreferrer" class="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white">Facebook</a>
          <button type="button" onclick="copyProductShareLink('${prod.id}')" class="col-span-2 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 text-white">Copy Details &amp; Link</button>
        </div>
      </div>`;
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    refreshIcons();
  };

  window.closeShareModal = function () {
    const modal = document.getElementById("share-modal");
    if (modal) { modal.classList.add("hidden"); modal.classList.remove("flex"); }
  };

  window.copyProductShareLink = function (productId) {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;
    const { shareText } = getProductShareData(prod);
    navigator.clipboard?.writeText(shareText).catch(() => {});
    showToast("Product details & link copied!");
  };

  window.openProductModal = function (productId) {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;
    state.modalProductId = productId;
    state.modalVariationIdx = 0;
    state.modalQty = 1;
    renderProductModal();
    const modal = document.getElementById("product-modal");
    if (modal) { modal.classList.remove("hidden"); modal.classList.add("flex"); }
  };

  window.closeProductModal = function () {
    const modal = document.getElementById("product-modal");
    if (modal) { modal.classList.add("hidden"); modal.classList.remove("flex"); }
  };

  window.selectModalVariation = function (idx) {
    state.modalVariationIdx = idx;
    state.modalQty = 1;
    renderProductModal();
  };

  window.changeModalQty = function (delta) {
    const prod = state.products.find((p) => p.id === state.modalProductId);
    const v = prod?.variations?.[state.modalVariationIdx];
    const maxStock = getVariantStock(v);
    const next = (state.modalQty || 1) + delta;
    state.modalQty = maxStock !== null ? Math.max(1, Math.min(maxStock, next)) : Math.max(1, next);
    renderProductModal();
  };

  function renderProductModal() {
    const prod = state.products.find((p) => p.id === state.modalProductId);
    const wrap = document.getElementById("product-modal-content");
    if (!prod || !wrap) return;
    const vars = prod.variations?.length ? prod.variations : [{ label: "Standard", price: 0 }];
    const v = vars[state.modalVariationIdx] || vars[0];
    const pct = getDiscountPercent(v.originalPrice, v.price);
    const stock = getVariantStock(v);
    const isOut = stock !== null && stock <= 0;
    const bulkMin = Number(prod.bulkMinUnits) || 0;
    const bulkAmt = Number(prod.bulkDiscountAmount) || 0;
    const hasBulk = bulkMin > 0 && bulkAmt > 0;

    wrap.innerHTML = `
      <div class="relative aspect-[3/4] md:aspect-auto bg-stone-100">
        <img src="${escapeHTML(prod.image)}" alt="${escapeHTML(prod.name)}" class="w-full h-full object-cover" onerror="this.src='https://placehold.co/600x800/064e3b/fde68a?text=AR+Product'" />
        ${pct > 0 ? `<span class="absolute top-4 left-4 px-3 py-1 rounded-full bg-red-600 text-white text-xs font-bold shadow">${pct}% OFF</span>` : ""}
      </div>
      <div class="p-6 sm:p-7 flex flex-col justify-between gap-5">
        <div class="space-y-4">
          <div class="flex items-start justify-between gap-3">
            <span class="px-3 py-1 rounded-full bg-brand-50 text-brand-900 text-xs font-semibold">${escapeHTML(prod.category)}</span>
            <div class="flex items-center gap-1.5">
              <button type="button" onclick="shareProductNative('${prod.id}')" title="Share product" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-stone-100 hover:bg-brand-50 text-stone-700 hover:text-brand-900 text-xs font-semibold transition-colors">
                <i data-lucide="share-2" class="w-3.5 h-3.5"></i>
                <span>Share</span>
              </button>
              <button type="button" onclick="closeProductModal()" class="p-1.5 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
          </div>
          <h3 class="font-display text-2xl sm:text-3xl font-bold text-brand-900">${escapeHTML(prod.name)}</h3>
          ${hasBulk ? `<div class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold"><i data-lucide="tag" class="w-3.5 h-3.5 text-amber-600"></i><span>Bulk Offer: Buy ${bulkMin}+ units &amp; save ${formatPKR(bulkAmt)}</span></div>` : ""}
          <p class="text-sm text-stone-600 leading-relaxed">${escapeHTML(prod.description || "")}</p>
          <div>
            <p class="text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">Select Size / Weight</p>
            <div class="flex flex-wrap gap-2">
              ${vars.map((item, i) => {
                const st = getVariantStock(item);
                const disabled = st !== null && st <= 0;
                return `<button type="button" ${disabled ? "disabled" : ""} onclick="selectModalVariation(${i})" class="px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${disabled ? "bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed" : i === state.modalVariationIdx ? "bg-brand-900 text-white border-brand-900" : "bg-white text-stone-700 border-stone-300 hover:border-brand-700"}">${escapeHTML(item.label)} — ${formatPKR(item.price)}${st !== null ? ` (${st > 0 ? st + " left" : "Out"})` : ""}</button>`;
              }).join("")}
            </div>
          </div>
        </div>
        <div class="pt-4 border-t border-stone-200 space-y-3">
          <div class="flex items-center justify-between">
            <div>
              ${pct > 0 ? `<p class="text-xs text-stone-400 line-through">${formatPKR(v.originalPrice)}</p>` : ""}
              <p class="text-2xl font-bold text-brand-900">Now ${formatPKR(v.price)}</p>
            </div>
            <div class="inline-flex items-center border border-stone-300 rounded-xl bg-stone-50">
              <button type="button" onclick="changeModalQty(-1)" class="px-3 py-2 font-bold text-stone-700">−</button>
              <span class="px-3 py-2 text-sm font-bold text-stone-900">${state.modalQty}</span>
              <button type="button" onclick="changeModalQty(1)" class="px-3 py-2 font-bold text-stone-700">+</button>
            </div>
          </div>
          <button type="button" ${isOut ? "disabled" : ""} onclick="addModalProductToCart()" class="w-full py-3.5 rounded-xl ${isOut ? "bg-stone-300 text-stone-500 cursor-not-allowed" : "bg-accent-600 hover:bg-accent-500 text-white"} font-semibold text-sm shadow-md transition-colors">${isOut ? "Out of Stock" : "Add to Cart"}</button>
        </div>
      </div>`;
    refreshIcons();
  }

  window.quickAddProduct = function (productId) {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;
    const v = prod.variations?.[0] || { label: "Standard", price: 0 };
    addToCartItem(prod, v, 1);
  };

  window.addModalProductToCart = function () {
    const prod = state.products.find((p) => p.id === state.modalProductId);
    if (!prod) return;
    const v = prod.variations?.[state.modalVariationIdx] || { label: "Standard", price: 0 };
    addToCartItem(prod, v, state.modalQty || 1);
    closeProductModal();
    openCart();
  };

  function addToCartItem(prod, variation, qty) {
    const maxStock = getVariantStock(variation);
    if (maxStock !== null && maxStock <= 0) return showToast("This variant is out of stock.");
    const existing = state.cart.find((i) => i.productId === prod.id && i.variationLabel === variation.label);
    const nextQty = (existing ? existing.qty : 0) + qty;
    if (maxStock !== null && nextQty > maxStock) {
      return showToast(`Only ${maxStock} units available in stock.`);
    }
    if (existing) existing.qty = nextQty;
    else state.cart.push({ productId: prod.id, name: prod.name, image: prod.image, variationLabel: variation.label, price: variation.price, qty });
    saveSession();
    updateCartBadge();
    showToast(`Added ${prod.name} (${variation.label}) to cart.`);
  }

  window.openCart = function () {
    state.cartView = "cart";
    const drawer = document.getElementById("cart-drawer");
    if (drawer) { drawer.classList.remove("hidden"); drawer.classList.add("flex"); }
    renderCartDrawer();
  };

  window.closeCart = function () {
    const drawer = document.getElementById("cart-drawer");
    if (drawer) { drawer.classList.add("hidden"); drawer.classList.remove("flex"); }
  };

  window.updateCartQty = function (idx, delta) {
    const item = state.cart[idx];
    if (!item) return;
    const next = item.qty + delta;
    if (next <= 0) {
      state.cart.splice(idx, 1);
    } else {
      const prod = state.products.find((p) => p.id === item.productId);
      const v = prod?.variations?.find((vr) => vr.label === item.variationLabel);
      const maxStock = getVariantStock(v);
      if (maxStock !== null && next > maxStock) return showToast(`Only ${maxStock} units available.`);
      item.qty = next;
    }
    saveSession();
    updateCartBadge();
    renderCartDrawer();
  };

  window.goToCheckout = function () {
    if (state.cart.length === 0) return;
    if (!state.currentUser && !state.isAdmin && !state.isSuperUser) {
      state.authAfterAction = "checkout";
      openAuthOrProfile();
      return;
    }
    state.cartView = "checkout";
    renderCartDrawer();
  };

  window.continueWithoutLoginToCheckout = function (checked) {
    if (!checked) return;
    state.authAfterAction = null;
    closeAuthModal();
    state.cartView = "checkout";
    const drawer = document.getElementById("cart-drawer");
    if (drawer) { drawer.classList.remove("hidden"); drawer.classList.add("flex"); }
    renderCartDrawer();
  };

  function renderCartDrawer() {
    const title = document.getElementById("cart-drawer-title");
    const body = document.getElementById("cart-drawer-body");
    const footer = document.getElementById("cart-drawer-footer");
    if (!body || !footer) return;

    if (state.cartView === "confirmation" && state.lastOrder) {
      const o = normalizeOrder(state.lastOrder);
      if (title) title.textContent = "Order Confirmed";
      body.innerHTML = `
        <div class="p-5 rounded-2xl bg-brand-50 border border-brand-200 space-y-3 text-sm">
          <p class="font-bold text-brand-900 text-base">Order ID: ${escapeHTML(o.id)}</p>
          <p class="text-stone-700">Customer: <strong>${escapeHTML(o.customer.fullName)}</strong> (${escapeHTML(o.customer.phone)})</p>
          <p class="text-stone-700">Address: ${escapeHTML([o.customer.address, o.customer.area, o.customer.city].filter(Boolean).join(", "))}</p>
          <p class="text-stone-700">Total Payable: <strong>${formatPKR(o.total)}</strong></p>
        </div>
        ${!state.currentUser && !state.isAdmin && !state.isSuperUser ? `
          <div class="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-xs">
            <div>
              <p class="font-bold text-amber-950">Login or Create Account (to track order)</p>
              <p class="text-amber-800">Save this order to your account and check delivery status anytime.</p>
            </div>
            <button type="button" onclick="closeCart(); openAuthOrProfile();" class="px-3.5 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 text-white font-semibold shrink-0">Account</button>
          </div>
        ` : ""}`;
      footer.innerHTML = `
        <a href="https://wa.me/${encodeURIComponent(state.settings.whatsapp)}?text=${encodeURIComponent(`Assalam-o-Alaikum ${state.settings.brandName}, Order ${o.id} (${formatPKR(o.total)}) for ${o.customer.fullName} - ${[o.customer.address, o.customer.area, o.customer.city].filter(Boolean).join(", ")}`)}" target="_blank" rel="noopener noreferrer" class="block w-full text-center py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm">Send Order on WhatsApp</a>
        <button type="button" onclick="closeCart()" class="w-full py-2.5 rounded-xl bg-stone-200 text-stone-800 font-semibold text-sm">Continue Shopping</button>`;
      return;
    }

    if (state.cartView === "checkout") {
      if (title) title.textContent = "Checkout";
      const totals = calculateCartTotals();
      const u = state.currentUser || {};
      body.innerHTML = `
        ${!state.currentUser && !state.isAdmin && !state.isSuperUser ? `
          <div class="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 mb-3.5 text-xs">
            <div>
              <p class="font-bold text-amber-950">Login or Create Account</p>
              <p class="text-amber-800">Track your order history anytime after checkout.</p>
            </div>
            <button type="button" onclick="closeCart(); openAuthOrProfile();" class="px-3 py-1.5 rounded-xl bg-brand-900 hover:bg-brand-800 text-white font-semibold shrink-0">Account</button>
          </div>
        ` : ""}
        <form id="checkout-form" onsubmit="submitOrder(event)" class="space-y-3.5 text-sm">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Full Name *</label><input required name="fullName" value="${escapeHTML(u.name || "")}" placeholder="e.g. Muhammad Ali" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none focus:border-brand-700" /></div>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Phone / WhatsApp *</label><input required name="phone" value="${escapeHTML(u.phone || "")}" placeholder="0300-1234567" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none focus:border-brand-700" /></div>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Email</label><input type="email" name="email" value="${escapeHTML(u.email || "")}" placeholder="you@example.com" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none focus:border-brand-700" /></div>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">City *</label><input required id="checkout-city" name="city" value="${escapeHTML(u.city || "Karachi")}" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none focus:border-brand-700" /></div>
            <div class="sm:col-span-2"><label class="text-xs font-semibold text-stone-600 block mb-1">Area *</label><input required id="checkout-area" name="area" value="${escapeHTML(u.area || "")}" placeholder="Clifton / DHA / Gulshan" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none focus:border-brand-700" /></div>
          </div>
          <div class="p-3.5 rounded-2xl border border-stone-200 bg-stone-50 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-brand-900 flex items-center gap-1.5"><i data-lucide="map-pin" class="w-4 h-4"></i> Pin Picker</span>
              <button type="button" onclick="useCurrentLocationPin()" class="text-xs font-semibold text-brand-800 hover:underline">Use GPS</button>
            </div>
            <div id="checkout-leaflet-map" class="w-full h-44 rounded-xl overflow-hidden border border-stone-300 bg-emerald-50"></div>
          </div>
          <div><label class="text-xs font-semibold text-stone-600 block mb-1">Full Delivery Address *</label><textarea required id="checkout-address" name="address" rows="2" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none focus:border-brand-700">${escapeHTML(u.address || "")}</textarea></div>
          <div><label class="text-xs font-semibold text-stone-600 block mb-1">Order Notes (optional)</label><input name="notes" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none focus:border-brand-700" /></div>
        </form>`;
      footer.innerHTML = `
        <div class="flex items-center justify-between text-sm font-bold text-brand-900">
          <span>Total (Cash on Delivery)</span>
          <span>${formatPKR(totals.grandTotal)}</span>
        </div>
        <div class="flex gap-2">
          <button type="button" onclick="window.setCartView('cart')" class="px-4 py-3 rounded-xl bg-stone-200 text-stone-800 text-sm font-semibold">Back</button>
          <button type="submit" form="checkout-form" class="flex-1 py-3 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold">Confirm Order</button>
        </div>`;
      setTimeout(initCheckoutMap, 60);
      refreshIcons();
      return;
    }

    if (title) title.textContent = "Your Cart";
    if (state.cart.length === 0) {
      body.innerHTML = `<div class="text-center py-16 text-stone-500 text-sm">Your cart is empty.</div>`;
      footer.innerHTML = `<button type="button" onclick="closeCart()" class="w-full py-3 rounded-xl bg-brand-900 text-white text-sm font-semibold">Browse Products</button>`;
      return;
    }

    const totals = calculateCartTotals();
    body.innerHTML = state.cart.map((item, idx) => `
      <div class="flex gap-3 p-3 rounded-2xl border border-stone-200 bg-white">
        <img src="${escapeHTML(item.image)}" alt="${escapeHTML(item.name)}" class="w-16 aspect-[3/4] rounded-xl object-cover bg-stone-100 shrink-0" />
        <div class="flex-1 min-w-0">
          <h4 class="font-semibold text-sm text-stone-900 truncate">${escapeHTML(item.name)}</h4>
          <p class="text-xs text-stone-500">${escapeHTML(item.variationLabel)} · ${formatPKR(item.price)}</p>
          <div class="flex items-center justify-between mt-2">
            <div class="inline-flex items-center border border-stone-300 rounded-lg">
              <button type="button" onclick="updateCartQty(${idx}, -1)" class="px-2 py-0.5 text-xs font-bold">−</button>
              <span class="px-2.5 py-0.5 text-xs font-semibold">${item.qty}</span>
              <button type="button" onclick="updateCartQty(${idx}, 1)" class="px-2 py-0.5 text-xs font-bold">+</button>
            </div>
            <span class="text-sm font-bold text-brand-900">${formatPKR(item.price * item.qty)}</span>
          </div>
        </div>
      </div>`).join("");

    footer.innerHTML = `
      <div class="space-y-1 text-xs text-stone-600">
        <div class="flex justify-between"><span>Subtotal (${totals.totalUnits} units)</span><span class="font-semibold text-stone-900">${formatPKR(totals.subtotal)}</span></div>
        ${totals.bulkDiscount > 0 ? `<div class="flex justify-between text-emerald-700 font-semibold"><span>Bulk Discount</span><span>−${formatPKR(totals.bulkDiscount)}</span></div>` : ""}
        <div class="flex justify-between"><span>Delivery</span><span class="font-semibold text-stone-900">${totals.delivery === 0 ? "FREE" : formatPKR(totals.delivery)}</span></div>
        <div class="flex justify-between text-sm font-bold text-brand-900 pt-1 border-t border-stone-200"><span>Grand Total</span><span>${formatPKR(totals.grandTotal)}</span></div>
      </div>
      <button type="button" onclick="goToCheckout()" class="w-full py-3 rounded-xl bg-accent-600 hover:bg-accent-500 text-white font-semibold text-sm shadow-md">Proceed to Checkout</button>`;
  }

  function initCheckoutMap() {
    const el = document.getElementById("checkout-leaflet-map");
    if (!el || typeof window.L === "undefined") return;
    if (state.leafletMap) { try { state.leafletMap.remove(); } catch (_) {} state.leafletMap = null; }
    try {
      const { lat, lng } = state.checkoutCoords;
      const map = window.L.map(el).setView([lat, lng], 14);
      window.L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19 }).addTo(map);
      const marker = window.L.marker([lat, lng], { draggable: true }).addTo(map);

      const syncPin = (latlng) => {
        state.checkoutCoords = { lat: latlng.lat, lng: latlng.lng };
        marker.setLatLng(latlng);
        reverseGeocodePin(latlng.lat, latlng.lng);
      };

      map.on("click", (ev) => syncPin(ev.latlng));
      marker.on("dragend", () => syncPin(marker.getLatLng()));
      state.leafletMap = map;
      state.leafletMarker = marker;
      setTimeout(() => map.invalidateSize(), 120);
    } catch (_) {}
  }

  async function reverseGeocodePin(lat, lng) {
    const cityEl = document.getElementById("checkout-city");
    const areaEl = document.getElementById("checkout-area");
    const addrEl = document.getElementById("checkout-address");
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`;
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error("Geocode failed");
      const data = await res.json();
      const a = data.address || {};
      const city = a.city || a.town || a.state_district || a.county || "";
      const area = a.suburb || a.neighbourhood || a.quarter || a.residential || a.hamlet || "";
      const streetParts = [a.house_number, a.road || a.pedestrian, a.suburb, a.city].filter(Boolean);
      const formatted = data.display_name || streetParts.join(", ");

      if (cityEl && city && !cityEl.dataset.userEdited) cityEl.value = city;
      if (areaEl && area) areaEl.value = area;
      if (addrEl && formatted) addrEl.value = formatted;
      showToast("Pin location & address updated.");
    } catch (_) {
      if (addrEl && !addrEl.value.trim()) {
        addrEl.value = `Pinned Location (${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)})`;
      }
      showToast("Pin moved. Please verify address details.");
    }
  }

  window.useCurrentLocationPin = function () {
    if (!navigator.geolocation) return showToast("GPS not supported.");
    showToast("Fetching GPS location...");
    navigator.geolocation.getCurrentPosition((pos) => {
      const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      state.checkoutCoords = coords;
      if (state.leafletMap && state.leafletMarker) {
        state.leafletMarker.setLatLng([coords.lat, coords.lng]);
        state.leafletMap.setView([coords.lat, coords.lng], 16);
      }
      reverseGeocodePin(coords.lat, coords.lng);
    }, () => showToast("Could not read GPS location."));
  };

  window.submitOrder = async function (e) {
    e.preventDefault();
    if (state.cart.length === 0) return;
    const form = new FormData(e.target);
    const totals = calculateCartTotals();
    const order = {
      id: "ORD-" + Math.floor(100000 + Math.random() * 900000),
      date: new Date().toISOString().slice(0, 10),
      status: "Pending",
      items: [...state.cart],
      freeGifts: totals.freeGifts,
      subtotal: totals.subtotal,
      bulkDiscount: totals.bulkDiscount,
      delivery: totals.delivery,
      total: totals.grandTotal,
      customer: {
        fullName: String(form.get("fullName") || "").trim(),
        phone: String(form.get("phone") || "").trim(),
        email: String(form.get("email") || "").trim(),
        city: String(form.get("city") || "").trim(),
        area: String(form.get("area") || "").trim(),
        address: String(form.get("address") || "").trim(),
        notes: String(form.get("notes") || "").trim()
      }
    };

    try {
      const res = await window.AR_API.placeOrder(order);
      if (!res || !res.ok) throw new Error(res?.error || "Order failed");
      const savedOrder = normalizeOrder({ ...order, id: res.orderId || order.id });
      state.lastOrder = savedOrder;
      state.cart = [];
      state.cartView = "confirmation";
      saveSession();
      updateCartBadge();
      renderCartDrawer();
      await hydrateFromBackend();
      showToast("Order placed & saved to Google Sheets!");
    } catch (err) {
      showToast("Order error: " + err.message);
    }
  };

  window.openAuthOrProfile = function () {
    if (state.isSuperUser || state.isAdmin) return openAdminPanel();

    const modal = document.getElementById("auth-modal");
    const title = document.getElementById("auth-modal-title");
    const body = document.getElementById("auth-modal-body");
    if (!modal || !title || !body) return;

    const user = state.currentUser;
    if (!user) {
      state.captchaA = Math.floor(2 + Math.random() * 7);
      state.captchaB = Math.floor(2 + Math.random() * 7);
      state.otpSentCode = "";
      renderAuthModal();
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      return;
    }

    const userEmail = String(user.email || "").trim().toLowerCase();
    const userPhone = String(user.phone || "").replace(/\D/g, "");
    const myOrders = (state.orders || []).filter((o) => {
      const c = o.customer || {};
      const cEmail = String(c.email || "").trim().toLowerCase();
      const cPhone = String(c.phone || "").replace(/\D/g, "");
      return (userEmail && cEmail === userEmail) || (userPhone && cPhone && cPhone === userPhone);
    });

    title.textContent = "My Account";
    body.innerHTML = `
      <div class="space-y-5">
        <div class="p-4 rounded-2xl bg-cream border border-stone-200 flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-11 h-11 rounded-full bg-brand-900 text-accent-400 flex items-center justify-center text-lg font-bold shrink-0">
              ${escapeHTML(user.avatar || "🌿")}
            </div>
            <div class="min-w-0">
              <p class="font-display font-bold text-brand-900 truncate">${escapeHTML(user.name || "Customer")}</p>
              <p class="text-xs text-stone-500 truncate">${escapeHTML(user.email || "")}</p>
            </div>
          </div>
          <button type="button" onclick="logoutUser()" class="px-3 py-1.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700 shrink-0">
            Logout
          </button>
        </div>

        <div class="rounded-2xl border border-stone-200 p-4 space-y-2 text-xs">
          <h4 class="font-nav font-bold uppercase tracking-wider text-stone-500 mb-2">Registration Profile</h4>
          <div class="flex justify-between gap-2"><span class="text-stone-500">Phone</span><span class="font-semibold text-stone-800">${escapeHTML(user.phone || "-")}</span></div>
          <div class="flex justify-between gap-2"><span class="text-stone-500">City</span><span class="font-semibold text-stone-800">${escapeHTML(user.city || "-")}</span></div>
          <div class="flex justify-between gap-2"><span class="text-stone-500">Area</span><span class="font-semibold text-stone-800">${escapeHTML(user.area || "-")}</span></div>
          <div class="flex justify-between gap-2"><span class="text-stone-500">Address</span><span class="font-semibold text-stone-800 text-right">${escapeHTML(user.address || "-")}</span></div>
        </div>

        <div class="space-y-2.5">
          <div class="flex items-center justify-between">
            <h4 class="font-nav text-xs font-bold uppercase tracking-wider text-stone-500">Order History</h4>
            <span class="text-[11px] font-semibold text-brand-800 bg-brand-50 px-2 py-0.5 rounded-full">${myOrders.length} order(s)</span>
          </div>
          ${
            myOrders.length
              ? `<div class="space-y-2 max-h-60 overflow-y-auto pr-1">
                  ${myOrders.map((o) => `
                    <div class="p-3 rounded-xl border border-stone-200 bg-stone-50/70 text-xs space-y-1">
                      <div class="flex items-center justify-between">
                        <span class="font-bold text-stone-900">${escapeHTML(o.id)}</span>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">${escapeHTML(o.status || "Pending")}</span>
                      </div>
                      <p class="text-[11px] text-stone-500">${escapeHTML(o.date || "")} • ${(o.items || []).length} item(s)</p>
                      <p class="font-bold text-brand-900">${formatPKR(o.total || 0)}</p>
                    </div>
                  `).join("")}
                </div>`
              : `<p class="text-xs text-stone-500 bg-stone-50 border border-dashed border-stone-300 rounded-xl p-4 text-center">No orders placed yet.</p>`
          }
        </div>
      </div>
    `;
    modal.classList.remove("hidden");
    modal.classList.add("flex");
  };

  window.closeAuthModal = function () {
    const modal = document.getElementById("auth-modal");
    if (modal) {
      modal.classList.add("hidden");
      modal.classList.remove("flex");
      const dialog = modal.firstElementChild;
      if (dialog) {
        dialog.classList.remove("max-w-5xl", "w-full", "h-[90vh]", "flex", "flex-col");
        dialog.classList.add("max-w-md", "w-full");
      }
      const body = document.getElementById("auth-modal-body");
      if (body) {
        body.classList.remove("flex-1", "max-h-none");
        body.classList.add("max-h-[82vh]");
      }
    }
  };

  window.switchAuthTab = function (tab, ev) {
    if (ev) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    state.authTab = tab === "register" ? "register" : "login";
    state.otpSentCode = "";
    renderAuthModal();
  };

  function renderAuthModal() {
    const modal = document.getElementById("auth-modal");
    const dialog = modal?.firstElementChild;
    const title = document.getElementById("auth-modal-title");
    const body = document.getElementById("auth-modal-body");
    if (!body) return;

    if (state.currentUser) {
      if (dialog) {
        dialog.classList.remove("max-w-md");
        dialog.classList.add("max-w-5xl", "w-full", "h-[90vh]", "flex", "flex-col");
      }
      body.classList.remove("max-h-[82vh]");
      body.classList.add("flex-1", "max-h-none");

      if (title) title.textContent = "My Account & Orders";
      const u = state.currentUser;
      const userEmail = String(u.email || "").trim().toLowerCase();
      const userPhone = String(u.phone || "").replace(/\D/g, "");
      const allMyOrders = (state.orders || []).filter((raw) => {
        const o = normalizeOrder(raw);
        const c = o.customer || {};
        const cEmail = String(c.email || "").trim().toLowerCase();
        const cPhone = String(c.phone || "").replace(/\D/g, "");
        return (userEmail && cEmail && cEmail === userEmail) || (userPhone && cPhone && cPhone === userPhone);
      }).map(normalizeOrder);

      const filter = state.userOrderFilter || "All";
      const myOrders = filter === "All"
        ? allMyOrders
        : allMyOrders.filter((o) => String(o.status || "Pending").toLowerCase() === filter.toLowerCase());

      const totalSpent = allMyOrders
        .filter((o) => !String(o.status || "").toLowerCase().includes("cancel"))
        .reduce((sum, o) => sum + (Number(o.total) || 0), 0);

      const addressText = [u.address, u.area, u.city].filter(Boolean).join(", ") || "-";

      body.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 text-sm h-full">
          <!-- Left Column: Profile & Stats -->
          <div class="lg:col-span-4 space-y-4">
            <div class="p-4 rounded-2xl bg-cream border border-stone-200 flex items-center justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-12 h-12 rounded-full bg-brand-900 text-accent-400 flex items-center justify-center text-xl font-bold shrink-0">
                  ${escapeHTML(u.avatar || "🌿")}
                </div>
                <div class="min-w-0">
                  <p class="font-display font-bold text-brand-900 text-base truncate">${escapeHTML(u.name || "Customer")}</p>
                  <p class="text-xs text-stone-500 truncate">${escapeHTML(u.email || "")}</p>
                </div>
              </div>
              <button type="button" onclick="logoutUser()" class="px-3 py-1.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700 shrink-0">
                Sign Out
              </button>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div class="p-3.5 rounded-xl bg-brand-50/70 border border-brand-200/70">
                <p class="text-[11px] font-semibold text-stone-500">Total Orders</p>
                <p class="font-display text-2xl font-bold text-brand-900 mt-0.5">${allMyOrders.length}</p>
              </div>
              <div class="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/70">
                <p class="text-[11px] font-semibold text-stone-500">Total Spent</p>
                <p class="font-display text-2xl font-bold text-brand-900 mt-0.5">${formatPKR(totalSpent)}</p>
              </div>
            </div>

            <div class="rounded-2xl border border-stone-200 p-4 space-y-2.5 text-xs bg-white">
              <h4 class="font-nav font-bold uppercase tracking-wider text-stone-500 mb-1.5">Registration Profile</h4>
              <div class="flex justify-between gap-2"><span class="text-stone-500">Phone</span><span class="font-semibold text-stone-800">${escapeHTML(u.phone || "-")}</span></div>
              <div class="flex justify-between gap-2"><span class="text-stone-500">City</span><span class="font-semibold text-stone-800">${escapeHTML(u.city || "-")}</span></div>
              <div class="flex justify-between gap-2"><span class="text-stone-500">Area</span><span class="font-semibold text-stone-800">${escapeHTML(u.area || "-")}</span></div>
              <div class="flex justify-between gap-2"><span class="text-stone-500">Address</span><span class="font-semibold text-stone-800 text-right">${escapeHTML(addressText)}</span></div>
            </div>
          </div>

          <!-- Right Column: Scrollable Order History -->
          <div class="lg:col-span-8 flex flex-col min-h-0 space-y-3">
            <div class="flex items-center justify-between gap-2 flex-wrap pb-2 border-b border-stone-200">
              <h4 class="font-display text-lg font-bold text-brand-900">Order History <span class="text-xs font-sans font-semibold text-stone-500">(${myOrders.length})</span></h4>
              <div class="flex items-center gap-1.5 flex-wrap">
                ${["All", "Pending", "Confirmed", "Delivered"].map((st) => `
                  <button type="button" onclick="state.userOrderFilter='${st}'; renderAuthModal();" class="px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${filter === st ? "bg-brand-900 text-white border-brand-900" : "bg-white text-stone-600 border-stone-200 hover:border-brand-700"}">${st}</button>
                `).join("")}
              </div>
            </div>

            ${
              myOrders.length
                ? `<div class="space-y-3 overflow-y-auto pr-1 flex-1">
                    ${myOrders.map((o) => {
                      const stLower = String(o.status || "Pending").toLowerCase();
                      const badgeCls = stLower.includes("deliver")
                        ? "bg-emerald-100 text-emerald-800"
                        : stLower.includes("confirm")
                          ? "bg-blue-100 text-blue-800"
                          : "bg-amber-100 text-amber-800";
                      const itemsSummary = (o.items || []).map((it) => `${escapeHTML(it.name || "Item")} (${escapeHTML(it.variationLabel || "Standard")}) ×${Number(it.qty) || 1}`).join(", ");
                      return `
                        <div class="p-4 rounded-2xl border border-stone-200 bg-stone-50/70 text-xs space-y-2 hover:border-brand-700/40 transition-colors">
                          <div class="flex items-center justify-between gap-2 flex-wrap">
                            <div class="flex items-center gap-2">
                              <span class="font-bold text-sm text-stone-900">${escapeHTML(o.id)}</span>
                              <span class="text-[11px] text-stone-500">• ${escapeHTML(formatDisplayDate(o.date))}</span>
                            </div>
                            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${badgeCls}">${escapeHTML(o.status || "Pending")}</span>
                          </div>
                          ${itemsSummary ? `<p class="text-xs text-stone-700 leading-relaxed">${itemsSummary}</p>` : ""}
                          <div class="flex items-center justify-between pt-2 border-t border-stone-200/70">
                            <span class="text-[11px] text-stone-500">${(o.items || []).length} item(s) · Cash on Delivery</span>
                            <span class="text-sm font-bold text-brand-900">${formatPKR(o.total || 0)}</span>
                          </div>
                        </div>
                      `;
                    }).join("")}
                  </div>`
                : `<p class="text-xs text-stone-500 bg-stone-50 border border-dashed border-stone-300 rounded-2xl p-8 text-center">No ${escapeHTML(filter.toLowerCase())} orders found.</p>`
            }
          </div>
        </div>`;
      return;
    }

    if (dialog) {
      dialog.classList.remove("max-w-5xl", "h-[90vh]", "flex", "flex-col");
      dialog.classList.add("max-w-md", "w-full");
    }
    body.classList.remove("flex-1", "max-h-none");
    body.classList.add("max-h-[82vh]");

    if (title) title.textContent = state.authTab === "register" ? "Create Account" : "Login";
    body.innerHTML = `
      <div class="flex gap-2 p-1 rounded-xl bg-stone-100 mb-4" role="tablist">
        <button type="button" onclick="switchAuthTab('login', event)" class="flex-1 py-2 rounded-lg text-xs font-semibold ${state.authTab === "login" ? "bg-white text-brand-900 shadow-xs" : "text-stone-600"}">Login</button>
        <button type="button" onclick="switchAuthTab('register', event)" class="flex-1 py-2 rounded-lg text-xs font-semibold ${state.authTab === "register" ? "bg-white text-brand-900 shadow-xs" : "text-stone-600"}">Create Account</button>
      </div>
      ${state.authTab === "login" ? `
        <form onsubmit="handleLoginSubmit(event)" class="space-y-3 text-sm">
          <div><label class="text-xs font-semibold text-stone-600 block mb-1">Email</label><input type="email" required name="email" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none" /></div>
          <div><label class="text-xs font-semibold text-stone-600 block mb-1">Password</label><input type="password" required name="password" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none" /></div>
          <div class="p-3 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between gap-3">
            <span class="text-xs font-bold text-stone-700">CAPTCHA: ${state.captchaA} + ${state.captchaB} = ?</span>
            <input type="number" required name="captcha" class="w-24 px-3 py-1.5 text-sm bg-white border border-stone-300 rounded-lg outline-none" />
          </div>
          <button type="submit" class="w-full py-3 rounded-xl bg-brand-900 hover:bg-brand-800 text-white font-semibold text-sm">Sign In</button>
        </form>` : `
        <form onsubmit="handleRegisterSubmit(event)" class="space-y-3 text-sm">
          <div><label class="text-xs font-semibold text-stone-600 block mb-1">Full Name *</label><input required name="name" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none" /></div>
          <div><label class="text-xs font-semibold text-stone-600 block mb-1">Phone *</label><input required name="phone" placeholder="03001234567" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none" /></div>
          <div><label class="text-xs font-semibold text-stone-600 block mb-1">Email *</label><input type="email" required id="reg-email" name="email" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none" /></div>
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="text-xs font-semibold text-stone-600">OTP Verification (optional)</label>
              <button type="button" onclick="sendDemoOtp()" class="text-xs font-semibold text-brand-800 hover:underline">Send OTP</button>
            </div>
            <input name="otp" placeholder="Enter 6-digit OTP" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none" />
            <p id="reg-otp-hint" class="text-[11px] text-stone-500"></p>
          </div>
          <div><label class="text-xs font-semibold text-stone-600 block mb-1">Password *</label><input type="password" required name="password" class="w-full px-3.5 py-2 border border-stone-300 rounded-xl outline-none" /></div>
          <button type="submit" class="w-full py-3 rounded-xl bg-brand-900 hover:bg-brand-800 text-white font-semibold text-sm">Create Account</button>
        </form>`}
      <div class="mt-4 pt-3 border-t border-stone-200">
        <label class="flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer select-none">
          <input type="checkbox" onchange="continueWithoutLoginToCheckout(this.checked)" class="w-4 h-4 rounded border-stone-300 text-brand-900 focus:ring-brand-700" />
          <span>Continue without login (Checkout as Guest)</span>
        </label>
      </div>`;
  }

  window.sendDemoOtp = async function () {
    const email = String(document.getElementById("reg-email")?.value || "").trim();
    const name = String(document.querySelector('#auth-modal-body form input[name="name"]')?.value || "Valued Customer").trim();
    if (!email) return showToast("Please enter your email first.");
    state.otpSentCode = String(Math.floor(100000 + Math.random() * 900000));
    const hint = document.getElementById("reg-otp-hint");
    const otpInput = document.querySelector('#auth-modal-body form input[name="otp"]');
    if (otpInput) {
      otpInput.value = "";
      otpInput.placeholder = "Enter 6-digit OTP";
      otpInput.focus();
    }

    try {
      if (window.AR_API && typeof window.AR_API.sendOtp === "function") {
        const res = await window.AR_API.sendOtp(email, state.otpSentCode, name);
        if (res && res.ok) {
          if (hint) hint.innerHTML = `Verification code sent to <strong>${escapeHTML(email)}</strong>.`;
          showToast("Verification email sent!");
          return;
        }
        const errMsg = (res && res.error) ? String(res.error) : "Unknown backend error";
        if (hint) hint.innerHTML = `Error: <strong>${escapeHTML(errMsg)}</strong>`;
        showToast("OTP Error: " + errMsg);
        return;
      }
    } catch (err) {
      const errMsg = err && err.message ? err.message : String(err);
      if (hint) hint.innerHTML = `Network/API Error: <strong>${escapeHTML(errMsg)}</strong>`;
      showToast("OTP Error: " + errMsg);
      return;
    }

    if (hint) hint.innerHTML = `Could not send email. Please check Apps Script deployment &amp; permissions.`;
    showToast("Email sending failed. Re-deploy Apps Script.");
  };

  window.handleRegisterSubmit = async function (e) {
    e.preventDefault();
    const form = new FormData(e.target);
    const otp = String(form.get("otp") || "").trim();
    if (state.otpSentCode && otp && otp !== state.otpSentCode) return showToast("Invalid OTP.");
    const user = {
      id: "usr-" + Date.now(),
      name: String(form.get("name") || "").trim(),
      phone: String(form.get("phone") || "").trim(),
      email: String(form.get("email") || "").trim().toLowerCase(),
      password: String(form.get("password") || ""),
      avatar: state.selectedAvatar || "🌿"
    };
    try {
      const res = await window.AR_API.register(user);
      if (res && res.ok && res.user) {
        state.currentUser = res.user;
      } else {
        state.currentUser = { ...user, role: "customer" };
      }
      saveSession();
      renderHeaderAndFooter();
      if (state.authAfterAction === "checkout") {
        state.authAfterAction = null;
        closeAuthModal();
        state.cartView = "checkout";
        const drawer = document.getElementById("cart-drawer");
        if (drawer) { drawer.classList.remove("hidden"); drawer.classList.add("flex"); }
        renderCartDrawer();
      } else {
        renderAuthModal();
      }
      showToast("Account created!");
    } catch (err) {
      state.currentUser = { ...user, role: "customer" };
      saveSession();
      renderHeaderAndFooter();
      renderAuthModal();
      showToast("Account saved locally (backend notice: " + err.message + ")");
    }
  };

  window.handleLoginSubmit = async function (e) {
    e.preventDefault();
    const form = new FormData(e.target);
    const captcha = Number(form.get("captcha"));
    if (captcha !== state.captchaA + state.captchaB) return showToast("Incorrect CAPTCHA.");
    const email = String(form.get("email") || "").trim().toLowerCase();
    const password = String(form.get("password") || "");
    try {
      const res = await window.AR_API.login(email, password);
      if (!res || !res.ok) throw new Error(res?.error || "Invalid credentials");
      const u = res.user;
      if (u.role === "superuser") {
        state.isSuperUser = true;
        state.isAdmin = true;
        if (res.store) applyStorePayload(res.store);
        saveSession();
        closeAuthModal();
        renderHeaderAndFooter();
        openAdminPanel();
        return;
      }
      if (u.role === "admin") {
        state.isAdmin = true;
        state.isSuperUser = false;
        if (res.store) applyStorePayload(res.store);
        saveSession();
        closeAuthModal();
        renderHeaderAndFooter();
        openAdminPanel();
        return;
      }
      state.currentUser = u;
      saveSession();
      renderHeaderAndFooter();
      if (state.authAfterAction === "checkout") {
        state.authAfterAction = null;
        closeAuthModal();
        state.cartView = "checkout";
        const drawer = document.getElementById("cart-drawer");
        if (drawer) { drawer.classList.remove("hidden"); drawer.classList.add("flex"); }
        renderCartDrawer();
      } else {
        renderAuthModal();
      }
      showToast("Welcome back, " + u.name + "!");
    } catch (err) {
      showToast(err.message);
    }
  };

  window.logoutUser = function () {
    state.currentUser = null;
    saveSession();
    renderHeaderAndFooter();
    renderAuthModal();
  };

  window.logoutAdmin = function () {
    state.isAdmin = false;
    state.isSuperUser = false;
    saveSession();
    closeAdminPanel();
    renderHeaderAndFooter();
    showToast("Logged out.");
  };

  window.handleDriveImageUpload = function (inputEl, targetInputId) {
    const file = inputEl.files && inputEl.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement("canvas");
        const maxDim = 900;
        let w = img.width, h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
          else { w = Math.round((w * maxDim) / h); h = maxDim; }
        }
        canvas.width = w; canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.82);

        try {
          showToast("Uploading image to Google Drive...");
          const res = await window.AR_API.uploadImage(dataUrl, file.name);
          if (!res || !res.ok || !res.url) throw new Error(res?.error || "Upload failed");
          const target = document.getElementById(targetInputId);
          if (target) target.value = res.url;
          if (targetInputId === "admin-logo-input") {
            state.settings.logoUrl = res.url;
            await window.AR_API.saveSettings(state.settings);
            renderHeaderAndFooter();
          }
          showToast("Uploaded to AR_Products_Media in Drive!");
        } catch (err) {
          showToast("Drive upload error: " + err.message);
        }
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  };

  window.openDriveMediaModal = async function (targetInputId) {
    state.drivePickerTargetInputId = targetInputId;
    const modal = document.getElementById("drive-media-modal");
    const grid = document.getElementById("drive-media-grid");
    if (!modal || !grid) return;
    grid.innerHTML = `<div class="col-span-full text-center py-10 text-xs text-stone-500">Loading Drive media...</div>`;
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    refreshIcons();

    try {
      const res = await window.AR_API.getMedia();
      const files = res?.files || [];
      if (!files.length) {
        grid.innerHTML = `<div class="col-span-full text-center py-10 text-xs text-stone-500">No images in AR_Products_Media yet.</div>`;
        return;
      }
      grid.innerHTML = files.map((f) => `
        <button type="button" onclick="selectDriveMedia('${escapeHTML(f.url)}')" class="group bg-white rounded-xl border border-stone-200 overflow-hidden text-left hover:border-brand-900 transition-all">
          <div class="aspect-square bg-stone-100 overflow-hidden">
            <img src="${escapeHTML(f.url)}" alt="${escapeHTML(f.name)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform" />
          </div>
          <p class="p-2 text-[10px] font-medium text-stone-700 truncate">${escapeHTML(f.name)}</p>
        </button>`).join("");
    } catch (err) {
      grid.innerHTML = `<div class="col-span-full text-center py-10 text-xs text-red-600">${escapeHTML(err.message)}</div>`;
    }
  };

  window.selectDriveMedia = function (url) {
    const target = document.getElementById(state.drivePickerTargetInputId);
    if (target) target.value = url;
    closeDriveMediaModal();
    showToast("Selected image from Google Drive.");
  };

  window.closeDriveMediaModal = function () {
    const modal = document.getElementById("drive-media-modal");
    if (modal) { modal.classList.add("hidden"); modal.classList.remove("flex"); }
  };

  function openAdminPanel() {
    const heading = document.getElementById("admin-panel-heading");
    if (heading) heading.textContent = state.isSuperUser ? "SuperUser Dashboard" : "Admin Dashboard";
    const modal = document.getElementById("admin-modal");
    if (modal) { modal.classList.remove("hidden"); modal.classList.add("flex"); }
    updateAdminBadges();
    switchAdminTab(state.adminTab || "products");
  }

  window.closeAdminPanel = function () {
    const modal = document.getElementById("admin-modal");
    if (modal) { modal.classList.add("hidden"); modal.classList.remove("flex"); }
  };

  function computeStoreAnalytics() {
    const orders = state.orders || [];
    const reviews = state.reviews || [];
    const now = new Date();
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    const extractMonthKey = (rawDate) => {
      if (!rawDate) return "";
      const str = String(rawDate).trim();
      const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})/);
      if (isoMatch) return `${isoMatch[1]}-${String(isoMatch[2]).padStart(2, "0")}`;
      const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
      if (dmyMatch) return `${dmyMatch[3]}-${String(dmyMatch[2]).padStart(2, "0")}`;
      const parsed = new Date(str);
      if (!Number.isNaN(parsed.getTime())) {
        return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}`;
      }
      return "";
    };

    let totalRevenue = 0;
    let mtdRevenue = 0;
    const totalOrders = orders.length;
    let deliveredOrders = 0;
    let pendingOrders = 0;
    const productSales = new Map();

    orders.forEach((o) => {
      const status = String(o.status || "Pending").toLowerCase();
      const amount = Number(o.total) || 0;
      const orderMonthKey = extractMonthKey(o.date);
      const isDelivered = status.includes("deliver") || status.includes("complet");

      if (isDelivered) deliveredOrders += 1;
      else pendingOrders += 1;

      if (status !== "cancelled" && status !== "canceled") {
        totalRevenue += amount;
        if (orderMonthKey === currentMonthKey) mtdRevenue += amount;
      }

      (o.items || []).forEach((item) => {
        const key = String(item.productId || item.name || "Unknown");
        const prev = productSales.get(key) || { name: item.name || key, units: 0, revenue: 0 };
        const qty = Number(item.qty) || 1;
        const lineTotal = Number(item.lineTotal) || (Number(item.price) || 0) * qty;
        prev.units += qty;
        prev.revenue += lineTotal;
        productSales.set(key, prev);
      });
    });

    const topProducts = Array.from(productSales.values()).sort((a, b) => b.revenue - a.revenue);
    const approvedReviews = reviews.filter((r) => r.status === "approved");
    const pendingReviews = reviews.filter((r) => r.status !== "approved");
    const avgRating = approvedReviews.length
      ? (approvedReviews.reduce((sum, r) => sum + (Number(r.rating) || 5), 0) / approvedReviews.length).toFixed(1)
      : "0.0";

    return {
      currentMonthKey,
      totalRevenue,
      mtdRevenue,
      totalOrders,
      deliveredOrders,
      pendingOrders,
      topProducts,
      totalReviews: reviews.length,
      approvedCount: approvedReviews.length,
      pendingCount: pendingReviews.length,
      avgRating
    };
  }

  function renderAdminAnalyticsTab(container) {
    const a = computeStoreAnalytics();
    container.innerHTML = `
      <div class="space-y-6">
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="bg-white p-4 rounded-2xl border border-stone-200">
            <p class="text-xs font-semibold text-stone-500">MTD Sales (${escapeHTML(a.currentMonthKey)})</p>
            <p class="font-display text-2xl font-bold text-brand-900 mt-1">${formatPKR(a.mtdRevenue)}</p>
          </div>
          <div class="bg-white p-4 rounded-2xl border border-stone-200">
            <p class="text-xs font-semibold text-stone-500">Total Revenue</p>
            <p class="font-display text-2xl font-bold text-brand-900 mt-1">${formatPKR(a.totalRevenue)}</p>
          </div>
          <div class="bg-white p-4 rounded-2xl border border-stone-200">
            <p class="text-xs font-semibold text-stone-500">Orders (Delivered / Total)</p>
            <p class="font-display text-2xl font-bold text-brand-900 mt-1">${a.deliveredOrders} <span class="text-sm font-normal text-stone-500">/ ${a.totalOrders}</span></p>
            <p class="text-[11px] text-amber-700 mt-0.5">Pending / Active: ${a.pendingOrders}</p>
          </div>
          <div class="bg-white p-4 rounded-2xl border border-stone-200">
            <p class="text-xs font-semibold text-stone-500">Reviews Summary</p>
            <p class="font-display text-2xl font-bold text-brand-900 mt-1">${a.avgRating} ★</p>
            <p class="text-[11px] text-stone-500 mt-0.5">${a.approvedCount} Approved • ${a.pendingCount} Pending</p>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-stone-200 overflow-hidden">
          <div class="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
            <h4 class="font-display font-bold text-brand-900">Product-Wise Sales Breakdown</h4>
            <span class="text-xs text-stone-500">${a.topProducts.length} product(s)</span>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-stone-50 text-stone-500 uppercase">
                <tr>
                  <th class="px-5 py-3">Product</th>
                  <th class="px-5 py-3 text-right">Units Sold</th>
                  <th class="px-5 py-3 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-stone-100">
                ${
                  a.topProducts.length
                    ? a.topProducts.map((p) => `
                        <tr>
                          <td class="px-5 py-3 font-semibold text-stone-800">${escapeHTML(p.name)}</td>
                          <td class="px-5 py-3 text-right text-stone-700">${p.units}</td>
                          <td class="px-5 py-3 text-right font-bold text-brand-900">${formatPKR(p.revenue)}</td>
                        </tr>
                      `).join("")
                    : `<tr><td colspan="3" class="px-5 py-6 text-center text-stone-400">No product sales recorded yet.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  window.switchAdminTab = function (tab) {
    state.adminTab = tab;
    const tabs = ["products", "categories", "orders", "promotions", "reviews", "users", "analytics", "settings"];
    tabs.forEach((t) => {
      const btn = document.getElementById(`admin-tab-${t}`);
      if (!btn) return;
      if (t === tab) {
        btn.classList.add("border-brand-900", "text-brand-900");
        btn.classList.remove("border-transparent", "text-stone-500");
      } else {
        btn.classList.remove("border-brand-900", "text-brand-900");
        btn.classList.add("border-transparent", "text-stone-500");
      }
    });
    const container = document.getElementById("admin-content");
    if (!container) return;
    if (tab === "analytics") renderAdminAnalyticsTab(container);
    else renderAdminContent();
    refreshIcons();
  };

  window.addDraftVariantRow = function () {
    state.draftProductVariants.push({ label: "", price: 0, originalPrice: "", stock: 10 });
    renderAdminContent();
  };

  window.removeDraftVariantRow = function (idx) {
    if (state.draftProductVariants.length <= 1) return showToast("At least one variant is required.");
    state.draftProductVariants.splice(idx, 1);
    renderAdminContent();
  };

  window.syncDraftVariant = function (idx, field, value) {
    if (state.draftProductVariants[idx]) state.draftProductVariants[idx][field] = value;
  };

  window.saveAdminProduct = async function (e) {
    e.preventDefault();
    const form = new FormData(e.target);
    const name = String(form.get("name") || "").trim();
    const category = String(form.get("category") || state.categories[0]?.name || "Herbal Oil").trim();
    const image = String(form.get("image") || "").trim() || "https://placehold.co/600x800/064e3b/fde68a?text=AR+Product";
    const description = String(form.get("description") || "").trim();
    const bulkMinUnits = Math.max(0, Number(form.get("bulkMinUnits")) || 0);
    const bulkDiscountAmount = Math.max(0, Number(form.get("bulkDiscountAmount")) || 0);

    const variations = (state.draftProductVariants || [])
      .map((v) => {
        const price = Number(v.price) || 0;
        const orig = Number(v.originalPrice) || 0;
        const stock = v.stock === "" || v.stock === undefined ? undefined : Math.max(0, Math.floor(Number(v.stock) || 0));
        return {
          label: String(v.label || "Standard").trim() || "Standard",
          price,
          ...(orig > price ? { originalPrice: orig } : {}),
          ...(stock !== undefined ? { stock } : {})
        };
      })
      .filter((v) => v.price > 0);

    if (state.editingProductId) {
      const existing = state.products.find((p) => p.id === state.editingProductId);
      if (existing) Object.assign(existing, { name, category, image, description, bulkMinUnits, bulkDiscountAmount, variations });
      state.editingProductId = null;
    } else {
      state.products.push({
        id: "prod-" + Date.now(),
        name,
        category,
        image,
        description,
        bulkMinUnits,
        bulkDiscountAmount,
        variations
      });
    }
    state.draftProductVariants = [];

    try {
      await window.AR_API.saveProducts(state.products);
      renderCategoriesUI();
      renderProducts();
      renderAdminContent();
      showToast("Products saved to Google Sheets!");
    } catch (err) {
      showToast("Save error: " + err.message);
    }
  };

  window.editAdminProduct = function (id) {
    state.editingProductId = id;
    state.draftProductVariants = [];
    renderAdminContent();
    const content = document.getElementById("admin-content");
    if (content) content.scrollTo({ top: 0, behavior: "smooth" });
  };

  window.cancelEditProduct = function () {
    state.editingProductId = null;
    state.draftProductVariants = [];
    renderAdminContent();
  };

  window.editAdminCategory = function (id) {
    state.editingCategoryId = id;
    renderAdminContent();
  };

  let draggedProductIdx = null;

  window.onProductDragStart = function (e, idx) {
    draggedProductIdx = idx;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(idx));
    e.currentTarget.classList.add("opacity-50");
  };

  window.onProductDragEnd = function (e) {
    e.currentTarget.classList.remove("opacity-50");
    document.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
    draggedProductIdx = null;
  };

  window.onProductDragOver = function (e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    e.currentTarget.classList.add("drag-over");
  };

  window.onProductDragLeave = function (e) {
    e.currentTarget.classList.remove("drag-over");
  };

  window.onProductDrop = async function (e, targetIdx) {
    e.preventDefault();
    e.currentTarget.classList.remove("drag-over");
    const fromIdx = draggedProductIdx !== null ? draggedProductIdx : Number(e.dataTransfer.getData("text/plain"));
    if (Number.isNaN(fromIdx) || fromIdx === targetIdx || fromIdx < 0 || fromIdx >= state.products.length) return;
    const [moved] = state.products.splice(fromIdx, 1);
    state.products.splice(targetIdx, 0, moved);
    renderProducts();
    renderAdminContent();
    try {
      await window.AR_API.saveProducts(state.products);
      showToast("Product sequence saved!");
    } catch (err) {
      showToast("Sequence save error: " + err.message);
    }
  };

  window.deleteAdminProduct = function (id) {
    openConfirmModal("Delete this product permanently?", async () => {
      state.products = state.products.filter((p) => p.id !== id);
      await window.AR_API.saveProducts(state.products);
      renderCategoriesUI();
      renderProducts();
      renderAdminContent();
      showToast("Product deleted.");
    });
  };

  window.saveAdminCategory = async function (e) {
    e.preventDefault();
    const form = new FormData(e.target);
    const name = String(form.get("name") || "").trim();
    const subtitle = String(form.get("subtitle") || "").trim();
    const icon = String(form.get("icon") || "🌿").trim() || "🌿";
    const image = String(form.get("image") || "").trim();
    if (state.editingCategoryId) {
      const cat = state.categories.find((c) => c.id === state.editingCategoryId);
      if (cat) Object.assign(cat, { name, subtitle, icon, image });
      state.editingCategoryId = null;
    } else {
      state.categories.push({ id: "cat-" + Date.now(), name, subtitle, icon, image });
    }
    await window.AR_API.saveCategories(state.categories);
    renderCategoriesUI();
    updateAdminBadges();
    renderAdminContent();
    showToast("Categories saved.");
  };

  window.saveAdminPromotion = async function (e) {
    e.preventDefault();
    const form = new FormData(e.target);
    const promo = {
      id: state.editingPromotionId || ("promo-" + Date.now()),
      title: String(form.get("title") || "").trim(),
      buyProductId: String(form.get("buyProductId") || "").trim(),
      buyQty: Math.max(1, Number(form.get("buyQty")) || 1),
      freeProductId: String(form.get("freeProductId") || "").trim(),
      freeQty: Math.max(1, Number(form.get("freeQty")) || 1)
    };
    const idx = state.promotions.findIndex((p) => p.id === promo.id);
    if (idx >= 0) state.promotions[idx] = promo;
    else state.promotions.push(promo);
    state.editingPromotionId = null;
    await window.AR_API.savePromotions(state.promotions);
    renderAdminContent();
    showToast("Promotions saved.");
  };

  window.deleteAdminPromotion = function (id) {
    openConfirmModal("Delete this promotion?", async () => {
      state.promotions = state.promotions.filter((p) => p.id !== id);
      await window.AR_API.savePromotions(state.promotions);
      renderAdminContent();
      showToast("Promotion deleted.");
    });
  };

  window.moderateReview = async function (reviewId, status) {
    const rev = state.reviews.find((r) => r.id === reviewId);
    if (!rev) return;
    rev.status = status;
    await window.AR_API.saveReviews(state.reviews);
    updateAdminBadges();
    renderReviewsSection();
    renderAdminContent();
    showToast(`Review ${status}.`);
  };

  window.updateOrderStatus = async function (orderId, status) {
    const ord = state.orders.find((o) => o.id === orderId);
    if (!ord) return;
    ord.status = status;
    await window.AR_API.updateOrderStatus(orderId, status);
    renderAdminContent();
    showToast(`Order ${orderId} → ${status}`);
  };

  window.printOrderSlip = function (orderId) {
    const cleanId = String(orderId || "").trim();
    const rawOrder = (state.lastOrder && String(state.lastOrder.id || "").trim() === cleanId)
      ? state.lastOrder
      : state.orders.find((o) => String(o.id || "").trim() === cleanId);
    if (!rawOrder) return showToast("Order slip not found.");
    const o = normalizeOrder(rawOrder);
    const itemsHtml = o.items.length
      ? o.items.map((it) => `
          <tr>
            <td style="padding:6px 4px;border-bottom:1px dashed #ddd;">${escapeHTML(it.name || "Item")} (${escapeHTML(it.variationLabel || "Standard")})</td>
            <td style="padding:6px 4px;border-bottom:1px dashed #ddd;text-align:center;">${Number(it.qty) || 1}</td>
            <td style="padding:6px 4px;border-bottom:1px dashed #ddd;text-align:right;">${formatPKR((Number(it.price) || 0) * (Number(it.qty) || 1))}</td>
          </tr>`).join("")
      : `<tr><td colspan="3" style="padding:6px 4px;color:#666;">Items summary unavailable</td></tr>`;

    const win = window.open("", "_blank", "width=460,height=680");
    if (!win) return showToast("Pop-up blocked. Allow pop-ups to print slip.");
    win.document.write(`<!DOCTYPE html><html><head><title>Slip - ${escapeHTML(o.id)}</title>
      <style>body{font-family:Inter,Arial,sans-serif;padding:20px;color:#1c1917;max-width:400px;margin:0 auto;}h2{margin:0 0 4px;color:#064e3b;}table{width:100%;border-collapse:collapse;font-size:12px;margin-top:12px;}.meta{font-size:12px;color:#444;line-height:1.5;margin-top:8px;}.tot{margin-top:12px;border-top:2px solid #064e3b;padding-top:8px;font-size:13px;}</style>
      </head><body>
      <h2>${escapeHTML(state.settings.brandName)}</h2>
      <div class="meta"><strong>Order Slip:</strong> ${escapeHTML(o.id)}<br/><strong>Date:</strong> ${escapeHTML(o.date || "")} · <strong>Status:</strong> ${escapeHTML(o.status)}<br/>
      <strong>Customer:</strong> ${escapeHTML(o.customer.fullName || "—")} (${escapeHTML(o.customer.phone || "—")})<br/>
      <strong>Address:</strong> ${escapeHTML([o.customer.address, o.customer.area, o.customer.city].filter(Boolean).join(", ") || "—")}</div>
      <table><thead><tr><th style="text-align:left;border-bottom:1px solid #333;">Item</th><th style="text-align:center;border-bottom:1px solid #333;">Qty</th><th style="text-align:right;border-bottom:1px solid #333;">Amount</th></tr></thead><tbody>${itemsHtml}</tbody></table>
      <div class="tot"><div>Delivery: ${formatPKR(o.delivery)}</div><div style="font-size:16px;font-weight:700;margin-top:4px;">Total (COD): ${formatPKR(o.total)}</div></div>
      <script>window.onload=function(){window.print();};<\/script></body></html>`);
    win.document.close();
  };

  window.toggleUserActive = async function (userId) {
    const target = state.users.find((u) => String(u.id) === String(userId));
    const currentActive = target ? (target.active !== false && String(target.active).toLowerCase() !== "false") : true;
    const nextActive = !currentActive;
    if (target) {
      target.active = nextActive;
      renderAdminContent();
    }
    const res = await window.AR_API.toggleUserActive(userId);
    if (res && res.ok) {
      const confirmed = typeof res.active === "boolean" ? res.active : nextActive;
      if (target) target.active = confirmed;
      renderAdminContent();
      showToast(confirmed ? "User set to Active." : "User set to Inactive.");
    } else {
      await hydrateFromBackend();
      renderAdminContent();
      showToast(res?.error || "Could not update user status.");
    }
  };

  window.saveAdminSettings = async function (e) {
    e.preventDefault();
    const form = new FormData(e.target);
    state.settings.brandName = String(form.get("brandName") || "").trim() || "AR Products";
    state.settings.logoUrl = String(form.get("logoUrl") || "").trim();
    state.settings.email = String(form.get("email") || "").trim();
    state.settings.whatsapp = String(form.get("whatsapp") || "").trim();
    state.settings.address = String(form.get("address") || "").trim();
    state.settings.heroSubtitle = String(form.get("heroSubtitle") || "").trim();
    state.settings.deliveryCharges = Number(form.get("deliveryCharges")) || 0;
    state.settings.freeDeliveryThreshold = Number(form.get("freeDeliveryThreshold")) || 0;
    await window.AR_API.saveSettings(state.settings);
    renderHeaderAndFooter();
    showToast("Settings saved to Google Sheets!");
  };

  window.downloadStoreBackup = async function () {
    if (!state.isSuperUser) return showToast("SuperUser access required.");
    try {
      showToast("Preparing full JSON backup...");
      const res = await window.AR_API.backupStore();
      if (!res || !res.ok || !res.backup) throw new Error(res?.error || "Backup failed");
      const payload = JSON.stringify({ app: "AR Products", exportedAt: res.exportedAt || new Date().toISOString(), backup: res.backup }, null, 2);
      const blob = new Blob([payload], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `ar-products-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast("Backup downloaded!");
    } catch (err) {
      showToast("Backup error: " + err.message);
    }
  };

  window.restoreStoreBackupFile = function (inputEl) {
    if (!state.isSuperUser) return showToast("SuperUser access required.");
    const file = inputEl.files && inputEl.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target.result || "{}"));
        const backup = parsed.backup || parsed;
        if (!backup || typeof backup !== "object") throw new Error("Invalid backup file format.");
        openConfirmModal("Restore store data from this JSON backup? Current sheet data will be overwritten.", async () => {
          try {
            showToast("Restoring store from backup...");
            const res = await window.AR_API.restoreStore(backup);
            if (!res || !res.ok) throw new Error(res?.error || "Restore failed");
            if (res.store) applyStorePayload(res.store);
            renderAll();
            updateAdminBadges();
            renderAdminContent();
            showToast("Store restored successfully!");
          } catch (err) {
            showToast("Restore error: " + err.message);
          }
        });
      } catch (err) {
        showToast("Invalid JSON file: " + err.message);
      } finally {
        inputEl.value = "";
      }
    };
    reader.readAsText(file);
  };

  window.confirmFactoryResetStore = function () {
    if (!state.isSuperUser) return showToast("SuperUser access required.");
    openConfirmModal("Reset ALL catalog & order data (Categories, Products, Promotions, Reviews, Orders, Customers)? Admin & SuperUser accounts will remain protected.", async () => {
      try {
        showToast("Resetting store data...");
        const res = await window.AR_API.resetStore();
        if (!res || !res.ok) throw new Error(res?.error || "Reset failed");
        if (res.store) applyStorePayload(res.store);
        renderAll();
        updateAdminBadges();
        renderAdminContent();
        showToast("Store data reset complete (Admin accounts kept safe).");
      } catch (err) {
        showToast("Reset error: " + err.message);
      }
    });
  };

  function renderAdminContent() {
    const container = document.getElementById("admin-content");
    if (!container) return;

    if (state.adminTab === "categories") {
      const editing = state.categories.find((c) => c.id === state.editingCategoryId);
      container.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onsubmit="saveAdminCategory(event)" class="lg:col-span-5 bg-white p-5 rounded-2xl border border-stone-200 space-y-3 h-fit">
            <h3 class="font-display text-lg font-bold text-brand-900">${editing ? "Edit Category" : "Add Category"}</h3>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Name *</label><input required name="name" value="${escapeHTML(editing?.name || "")}" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl outline-none" /></div>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Subtitle</label><input name="subtitle" value="${escapeHTML(editing?.subtitle || "")}" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl outline-none" /></div>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Emoji</label><input name="icon" value="${escapeHTML(editing?.icon || "🌿")}" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl outline-none" /></div>
            <div>
              <label class="text-xs font-semibold text-stone-600 block mb-1">Image (Drive Upload / Picker)</label>
              <div class="flex gap-1.5">
                <input id="admin-cat-img" name="image" value="${escapeHTML(editing?.image || "")}" class="flex-1 px-3 py-2 text-xs border border-stone-300 rounded-xl outline-none" />
                <button type="button" onclick="openDriveMediaModal('admin-cat-img')" class="px-2.5 py-2 rounded-xl bg-brand-50 text-brand-900 text-xs font-semibold">Drive</button>
                <label class="px-2.5 py-2 rounded-xl bg-stone-100 text-xs font-semibold cursor-pointer">Upload<input type="file" accept="image/*" class="hidden" onchange="handleDriveImageUpload(this,'admin-cat-img')" /></label>
              </div>
            </div>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-brand-900 text-white text-sm font-semibold">Save Category</button>
          </form>
          <div class="lg:col-span-7 bg-white p-5 rounded-2xl border border-stone-200 space-y-2.5">
            ${state.categories.map((c) => `
              <div class="p-3 rounded-xl border border-stone-200 flex items-center justify-between gap-3">
                <div class="flex items-center gap-3"><span class="text-2xl">${escapeHTML(c.icon || "🌿")}</span><div><p class="font-semibold text-sm">${escapeHTML(c.name)}</p><p class="text-xs text-stone-500">${escapeHTML(c.subtitle || "")}</p></div></div>
                <button type="button" onclick="editAdminCategory('${c.id}')" class="px-2.5 py-1 rounded-lg bg-brand-50 text-brand-900 text-xs font-semibold">Edit</button>
              </div>`).join("")}
          </div>
        </div>`;
    } else if (state.adminTab === "orders") {
      container.innerHTML = `
        <div class="bg-white p-5 rounded-2xl border border-stone-200 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h3 class="font-display text-lg font-bold text-brand-900">Orders</h3>
            <button type="button" onclick="hydrateFromBackend()" class="px-3 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-900 text-xs font-semibold">Refresh Orders</button>
          </div>
          ${state.orders.length === 0 ? `<p class="text-sm text-stone-500">No orders yet.</p>` : state.orders.map((raw) => {
            const o = normalizeOrder(raw);
            const addrLine = [o.customer.address, o.customer.area, o.customer.city].filter(Boolean).join(", ");
            return `
            <div class="p-4 rounded-xl border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div class="space-y-1">
                <p class="font-bold text-sm text-brand-900">${escapeHTML(o.id)} — ${formatPKR(o.total)}</p>
                <p class="text-stone-700 font-medium">${escapeHTML(o.customer.fullName || "Guest")} ${o.customer.phone ? `(${escapeHTML(o.customer.phone)})` : ""}</p>
                ${addrLine ? `<p class="text-stone-500">${escapeHTML(addrLine)}</p>` : ""}
                ${o.items.length ? `<p class="text-stone-600">${o.items.map((it) => `${escapeHTML(it.name)} ×${Number(it.qty) || 1}`).join(", ")}</p>` : ""}
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <button type="button" onclick="printOrderSlip('${escapeHTML(o.id)}')" class="px-3 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-900 font-semibold inline-flex items-center gap-1.5">
                  <i data-lucide="printer" class="w-3.5 h-3.5"></i> Print Slip
                </button>
                <select onchange="updateOrderStatus('${escapeHTML(o.id)}', this.value)" class="px-3 py-1.5 rounded-lg border border-stone-300 bg-white font-semibold">
                  ${["Pending", "Confirmed", "Delivered"].map((st) => `<option value="${st}" ${o.status === st ? "selected" : ""}>${st}</option>`).join("")}
                </select>
              </div>
            </div>`;
          }).join("")}
        </div>`;
    } else if (state.adminTab === "promotions") {
      const prodOpts = state.products.map((p) => `<option value="${escapeHTML(p.id)}">${escapeHTML(p.name)}</option>`).join("");
      container.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onsubmit="saveAdminPromotion(event)" class="lg:col-span-5 bg-white p-5 rounded-2xl border border-stone-200 space-y-3 h-fit">
            <h3 class="font-display text-lg font-bold text-brand-900">Add Buy &amp; Get Promo</h3>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Title *</label><input required name="title" placeholder="Buy 2 Oils Get 1 Free" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl outline-none" /></div>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Buy Product</label><select name="buyProductId" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl bg-white">${prodOpts}</select></div>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Buy Qty</label><input type="number" min="1" name="buyQty" value="2" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl" /></div>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Free Product</label><select name="freeProductId" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl bg-white">${prodOpts}</select></div>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Free Qty</label><input type="number" min="1" name="freeQty" value="1" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl" /></div>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-brand-900 text-white text-sm font-semibold">Save Promotion</button>
          </form>
          <div class="lg:col-span-7 bg-white p-5 rounded-2xl border border-stone-200 space-y-2.5">
            ${state.promotions.length === 0 ? `<p class="text-sm text-stone-500">No active promotions.</p>` : state.promotions.map((pr) => `
              <div class="p-3.5 rounded-xl border border-stone-200 flex items-center justify-between gap-3 text-xs">
                <div><p class="font-bold text-sm text-brand-900">${escapeHTML(pr.title)}</p><p class="text-stone-500">Buy ${pr.buyQty} → Free ${pr.freeQty}</p></div>
                <button type="button" onclick="deleteAdminPromotion('${pr.id}')" class="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 font-semibold">Delete</button>
              </div>`).join("")}
          </div>
        </div>`;
    } else if (state.adminTab === "reviews") {
      container.innerHTML = `
        <div class="bg-white p-5 rounded-2xl border border-stone-200 space-y-3">
          <h3 class="font-display text-lg font-bold text-brand-900">Moderate Reviews</h3>
          ${state.reviews.length === 0 ? `<p class="text-sm text-stone-500">No reviews yet.</p>` : state.reviews.map((r) => `
            <div class="p-4 rounded-xl border border-stone-200 flex items-center justify-between gap-3 text-xs">
              <div><p class="font-bold">${escapeHTML(r.name)} · ${"★".repeat(r.rating || 5)} <span class="px-2 py-0.5 rounded-full bg-stone-100">${escapeHTML(r.status)}</span></p><p class="text-stone-600 mt-1">${escapeHTML(r.comment)}</p></div>
              <div class="flex gap-1.5">
                <button type="button" onclick="moderateReview('${r.id}','approved')" class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold">Approve</button>
                <button type="button" onclick="moderateReview('${r.id}','hidden')" class="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold">Hide</button>
              </div>
            </div>`).join("")}
        </div>`;
    } else if (state.adminTab === "users") {
      const visibleUsers = state.isSuperUser ? state.users : state.users.filter((u) => u.role !== "superuser");
      container.innerHTML = `
        <div class="bg-white p-5 rounded-2xl border border-stone-200 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h3 class="font-display text-lg font-bold text-brand-900">Users (Google Sheets)</h3>
            <span class="text-xs font-semibold text-stone-500">${visibleUsers.length} users</span>
          </div>
          ${visibleUsers.map((u) => {
            const uEmail = String(u.email || "").trim().toLowerCase();
            const uPhone = String(u.phone || "").replace(/\D/g, "");
            const userOrders = state.orders.filter((raw) => {
              const o = normalizeOrder(raw);
              const oEmail = String(o.customer?.email || "").trim().toLowerCase();
              const oPhone = String(o.customer?.phone || "").replace(/\D/g, "");
              return (uEmail && oEmail && uEmail === oEmail) || (uPhone && oPhone && uPhone === oPhone);
            });
            const isInactive = u.active === false || String(u.active).toLowerCase() === "false";
            const memberSince = String(u.createdAt || "—").replace(/^"+|"+$/g, "").slice(0, 10) || "—";
            return `
            <div class="p-3.5 rounded-xl border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div class="space-y-1">
                <div class="flex items-center gap-2 flex-wrap">
                  <p class="font-bold text-sm text-stone-900">${escapeHTML(u.name || "User")}</p>
                  <span class="text-[10px] px-2 py-0.5 rounded-full bg-stone-100 font-semibold">${escapeHTML(u.role || "customer")}</span>
                  <span class="text-[10px] px-2 py-0.5 rounded-full font-semibold ${isInactive ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-800"}">${isInactive ? "Inactive" : "Active"}</span>
                </div>
                <p class="text-stone-500">${escapeHTML(u.email || "—")}</p>
                <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-stone-600 pt-0.5">
                  <span><strong>Phone:</strong> ${escapeHTML(u.phone || "—")}</span>
                  <span><strong>Total Orders:</strong> ${userOrders.length}</span>
                  <span><strong>Member Since:</strong> ${escapeHTML(memberSince)}</span>
                </div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                ${u.role === "superuser"
                  ? `<span class="text-xs font-semibold text-amber-800">Protected</span>`
                  : `<button type="button" onclick="toggleUserActive('${escapeHTML(u.id)}')" class="px-3.5 py-1.5 rounded-lg font-semibold ${isInactive ? "bg-emerald-600 hover:bg-emerald-700 text-white" : "bg-red-50 hover:bg-red-100 text-red-700 border border-red-200"}">${isInactive ? "Set Active" : "Set Inactive"}</button>`}
              </div>
            </div>`;
          }).join("")}
        </div>`;
    } else if (state.adminTab === "settings") {
      const s = state.settings;
      container.innerHTML = `
        <div class="space-y-6">
          <form onsubmit="saveAdminSettings(event)" class="bg-white p-5 rounded-2xl border border-stone-200 space-y-3">
            <h3 class="font-display text-lg font-bold text-brand-900">Store Settings</h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label class="text-xs font-semibold text-stone-600 block mb-1">Brand Name</label><input name="brandName" value="${escapeHTML(s.brandName)}" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl outline-none" /></div>
              <div>
                <label class="text-xs font-semibold text-stone-600 block mb-1">Logo (Drive Upload / Picker)</label>
                <div class="flex gap-1.5">
                  <input id="admin-logo-input" name="logoUrl" value="${escapeHTML(s.logoUrl || "")}" class="flex-1 px-3 py-2 text-xs border border-stone-300 rounded-xl outline-none" />
                  <button type="button" onclick="openDriveMediaModal('admin-logo-input')" class="px-2.5 py-2 rounded-xl bg-brand-50 text-brand-900 text-xs font-semibold">Drive</button>
                  <label class="px-2.5 py-2 rounded-xl bg-stone-100 text-xs font-semibold cursor-pointer">Upload<input type="file" accept="image/*" class="hidden" onchange="handleDriveImageUpload(this,'admin-logo-input')" /></label>
                </div>
              </div>
              <div><label class="text-xs font-semibold text-stone-600 block mb-1">Email</label><input name="email" value="${escapeHTML(s.email)}" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl outline-none" /></div>
              <div><label class="text-xs font-semibold text-stone-600 block mb-1">WhatsApp</label><input name="whatsapp" value="${escapeHTML(s.whatsapp)}" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl outline-none" /></div>
              <div><label class="text-xs font-semibold text-stone-600 block mb-1">Delivery Charges</label><input type="number" name="deliveryCharges" value="${s.deliveryCharges}" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl outline-none" /></div>
              <div><label class="text-xs font-semibold text-stone-600 block mb-1">Free Delivery Threshold</label><input type="number" name="freeDeliveryThreshold" value="${s.freeDeliveryThreshold}" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl outline-none" /></div>
              <div class="sm:col-span-2"><label class="text-xs font-semibold text-stone-600 block mb-1">Address</label><input name="address" value="${escapeHTML(s.address)}" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl outline-none" /></div>
              <div class="sm:col-span-2"><label class="text-xs font-semibold text-stone-600 block mb-1">Hero Subtitle</label><textarea name="heroSubtitle" rows="2" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl outline-none">${escapeHTML(s.heroSubtitle)}</textarea></div>
            </div>
            <button type="submit" class="px-6 py-2.5 rounded-xl bg-brand-900 text-white text-sm font-semibold">Save Settings</button>
          </form>
          ${state.isSuperUser ? `
            <div class="bg-white p-5 rounded-2xl border border-amber-300/80 space-y-3">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 class="font-display text-lg font-bold text-brand-900">SuperUser Data Tools (Backup, Restore &amp; Reset)</h4>
                  <p class="text-xs text-stone-500">Protected tools for pre-migration snapshots. Admin &amp; SuperUser accounts stay protected during reset.</p>
                </div>
                <span class="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">SuperUser Only</span>
              </div>
              <div class="flex flex-wrap items-center gap-2.5 pt-1">
                <button type="button" onclick="downloadStoreBackup()" class="px-4 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-xs font-semibold">Download Backup (JSON)</button>
                <label class="px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-semibold cursor-pointer">
                  Restore from Backup
                  <input type="file" accept="application/json,.json" class="hidden" onchange="restoreStoreBackupFile(this)" />
                </label>
                <button type="button" onclick="confirmFactoryResetStore()" class="px-4 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-semibold">Factory Reset Store Data</button>
              </div>
            </div>
          ` : ""}
        </div>`;
    } else {
      const editing = state.products.find((p) => p.id === state.editingProductId);
      if (!state.draftProductVariants.length) {
        state.draftProductVariants = editing?.variations?.length
          ? editing.variations.map((v) => ({ label: v.label || "", price: v.price || 0, originalPrice: v.originalPrice || "", stock: v.stock ?? 10 }))
          : [{ label: "250g", price: 500, originalPrice: "", stock: 10 }];
      }
      const catOpts = state.categories.map((c) => `<option value="${escapeHTML(c.name)}" ${editing?.category === c.name ? "selected" : ""}>${escapeHTML(c.name)}</option>`).join("");
      container.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onsubmit="saveAdminProduct(event)" class="lg:col-span-5 bg-white p-5 rounded-2xl border border-stone-200 space-y-3 h-fit">
            <h3 class="font-display text-lg font-bold text-brand-900">${editing ? "Edit Product" : "Add Product"}</h3>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Name *</label><input required name="name" value="${escapeHTML(editing?.name || "")}" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl outline-none" /></div>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Category</label><select name="category" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl bg-white">${catOpts}</select></div>
            <div>
              <label class="text-xs font-semibold text-stone-600 block mb-1">Image (Drive Upload / Picker)</label>
              <div class="flex gap-1.5">
                <input id="admin-prod-img" name="image" value="${escapeHTML(editing?.image || "")}" class="flex-1 px-3 py-2 text-xs border border-stone-300 rounded-xl outline-none" />
                <button type="button" onclick="openDriveMediaModal('admin-prod-img')" class="px-2.5 py-2 rounded-xl bg-brand-50 text-brand-900 text-xs font-semibold">Drive</button>
                <label class="px-2.5 py-2 rounded-xl bg-stone-100 text-xs font-semibold cursor-pointer">Upload<input type="file" accept="image/*" class="hidden" onchange="handleDriveImageUpload(this,'admin-prod-img')" /></label>
              </div>
            </div>
            <div class="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-2">
              <div class="flex items-center justify-between">
                <label class="text-xs font-bold text-brand-900">Variants, Price &amp; Stock</label>
                <button type="button" onclick="addDraftVariantRow()" class="px-2 py-1 rounded-lg bg-brand-900 text-white text-[11px] font-semibold">+ Add</button>
              </div>
              <div class="grid grid-cols-12 gap-1 text-[10px] font-semibold text-stone-500 px-0.5">
                <span class="col-span-3">Size</span>
                <span class="col-span-3">Orig (MRP)</span>
                <span class="col-span-2">Sale</span>
                <span class="col-span-2">Stock</span>
                <span class="col-span-2"></span>
              </div>
              ${state.draftProductVariants.map((v, i) => `
                <div class="grid grid-cols-12 gap-1 items-center">
                  <input value="${escapeHTML(v.label)}" oninput="syncDraftVariant(${i},'label',this.value)" placeholder="250g" class="col-span-3 px-2 py-1.5 text-xs bg-white border border-stone-300 rounded-lg" />
                  <input type="number" value="${v.originalPrice || ""}" oninput="syncDraftVariant(${i},'originalPrice',this.value)" placeholder="Orig" title="Original price before discount (optional)" class="col-span-3 px-2 py-1.5 text-xs bg-white border border-stone-300 rounded-lg" />
                  <input type="number" value="${v.price || ""}" oninput="syncDraftVariant(${i},'price',this.value)" placeholder="Sale" title="Discounted / Selling price" class="col-span-2 px-2 py-1.5 text-xs bg-white border border-stone-300 rounded-lg" />
                  <input type="number" value="${v.stock ?? ""}" oninput="syncDraftVariant(${i},'stock',this.value)" placeholder="Qty" title="Stock quantity" class="col-span-2 px-2 py-1.5 text-xs bg-white border border-stone-300 rounded-lg" />
                  <button type="button" onclick="removeDraftVariantRow(${i})" class="col-span-2 py-1.5 rounded-lg bg-red-50 text-red-700 text-xs font-bold" title="Remove variant">✕</button>
                </div>`).join("")}
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div><label class="text-xs font-semibold text-stone-600 block mb-1">Bulk Min Units</label><input type="number" min="0" name="bulkMinUnits" value="${editing?.bulkMinUnits ?? 0}" class="w-full px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg" /></div>
              <div><label class="text-xs font-semibold text-stone-600 block mb-1">Bulk Discount (Rs.)</label><input type="number" min="0" name="bulkDiscountAmount" value="${editing?.bulkDiscountAmount ?? 0}" class="w-full px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg" /></div>
            </div>
            <div><label class="text-xs font-semibold text-stone-600 block mb-1">Description</label><textarea name="description" rows="2" class="w-full px-3 py-2 text-sm border border-stone-300 rounded-xl outline-none">${escapeHTML(editing?.description || "")}</textarea></div>
            <div class="flex gap-2">
              <button type="submit" class="flex-1 py-2.5 rounded-xl bg-brand-900 text-white text-sm font-semibold">${editing ? "Update Product" : "Save Product"}</button>
              ${editing ? `<button type="button" onclick="cancelEditProduct()" class="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-sm font-semibold">Cancel</button>` : ""}
            </div>
          </form>
          <div class="lg:col-span-7 bg-white p-5 rounded-2xl border border-stone-200 space-y-2.5">
            <div class="flex items-center justify-between pb-1">
              <p class="text-xs font-semibold text-stone-500">Drag &amp; drop products to reorder sequence</p>
              <span class="text-[11px] font-semibold text-brand-800 bg-brand-50 px-2.5 py-0.5 rounded-full">${state.products.length} items</span>
            </div>
            ${state.products.map((p, idx) => `
              <div draggable="true"
                ondragstart="onProductDragStart(event, ${idx})"
                ondragend="onProductDragEnd(event)"
                ondragover="onProductDragOver(event)"
                ondragleave="onProductDragLeave(event)"
                ondrop="onProductDrop(event, ${idx})"
                class="p-3 rounded-xl border border-stone-200 flex items-center justify-between gap-3 bg-white cursor-grab active:cursor-grabbing transition-colors hover:border-brand-700/40">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="text-stone-400 hover:text-brand-900 shrink-0" title="Drag to reorder"><i data-lucide="grip-vertical" class="w-4 h-4"></i></span>
                  <img src="${escapeHTML(p.image)}" alt="${escapeHTML(p.name)}" class="w-10 aspect-[3/4] rounded-lg object-cover bg-stone-100 shrink-0 pointer-events-none" />
                  <div class="min-w-0"><p class="font-semibold text-sm truncate">${escapeHTML(p.name)}</p><p class="text-xs text-stone-500">${escapeHTML(p.category)} · ${formatPKR(p.variations?.[0]?.price || 0)}</p></div>
                </div>
                <div class="flex gap-1.5 shrink-0">
                  <button type="button" onclick="editAdminProduct('${p.id}')" class="px-2.5 py-1 rounded-lg bg-brand-50 text-brand-900 text-xs font-semibold">Edit</button>
                  <button type="button" onclick="deleteAdminProduct('${p.id}')" class="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 text-xs font-semibold">Delete</button>
                </div>
              </div>`).join("")}
          </div>
        </div>`;
    }
    refreshIcons();
  }

  function renderReviewsSection() {
    const list = document.getElementById("approved-reviews-list");
    const avgScoreEl = document.getElementById("reviews-avg-score");
    const avgStarsEl = document.getElementById("reviews-avg-stars");
    const breakdownEl = document.getElementById("reviews-breakdown");
    const totalEl = document.getElementById("reviews-total-count");
    if (!list) return;
    const approved = state.reviews.filter((r) => r.status === "approved");

    if (avgScoreEl && avgStarsEl && totalEl) {
      if (approved.length > 0) {
        const avg = (approved.reduce((sum, r) => sum + (Number(r.rating) || 5), 0) / approved.length).toFixed(1);
        const rounded = Math.max(1, Math.min(5, Math.round(Number(avg))));
        avgScoreEl.textContent = avg;
        avgStarsEl.textContent = "★".repeat(rounded) + "☆".repeat(5 - rounded);
        totalEl.textContent = `${approved.length} ${approved.length === 1 ? "Review" : "Reviews"}`;
      } else {
        avgScoreEl.textContent = "5.0";
        avgStarsEl.textContent = "★★★★★";
        totalEl.textContent = "0 Reviews";
      }
    }

    if (breakdownEl) {
      const counts = [5, 4, 3, 2, 1].map((star) => ({ star, count: approved.filter((r) => (Number(r.rating) || 5) === star).length }));
      const maxCount = Math.max(1, ...counts.map((c) => c.count));
      breakdownEl.innerHTML = counts.map(({ star, count }) => `
        <div class="flex items-center gap-1.5">
          <span class="w-6 text-right font-semibold text-stone-600">${star}★</span>
          <div class="w-16 h-1.5 rounded-full bg-stone-100 overflow-hidden"><div class="h-full rounded-full bg-accent-500" style="width:${approved.length ? Math.round((count / maxCount) * 100) : (star === 5 ? 100 : 0)}%"></div></div>
          <span class="w-3 text-stone-400">${count}</span>
        </div>`).join("");
    }

    if (approved.length === 0) {
      list.innerHTML = `<div class="sm:col-span-2 p-8 rounded-3xl bg-white border border-stone-200/80 text-center text-sm text-stone-500">No published reviews yet.</div>`;
      return;
    }

    const perPage = 4;
    const totalPages = Math.ceil(approved.length / perPage);
    if (state.reviewsPage >= totalPages) state.reviewsPage = 0;
    if (state.reviewsPage < 0) state.reviewsPage = totalPages - 1;

    const start = state.reviewsPage * perPage;
    const visibleReviews = approved.slice(start, start + perPage);

    list.innerHTML = visibleReviews.map((r) => {
      const stars = Math.max(1, Math.min(5, Number(r.rating) || 5));
      return `
        <article class="p-5 rounded-2xl bg-white border border-stone-200/90 space-y-2.5 h-full flex flex-col justify-between animate-fade-in">
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold text-sm text-stone-900 truncate">${escapeHTML(r.name || "Anonymous")}</span>
            <span class="text-accent-500 text-xs shrink-0">${"★".repeat(stars)}${"☆".repeat(5 - stars)}</span>
          </div>
          <p class="text-sm text-stone-700 leading-relaxed">&ldquo;${escapeHTML(r.comment)}&rdquo;</p>
        </article>`;
    }).join("") + (totalPages > 1 ? `
      <div class="sm:col-span-2 flex items-center justify-between pt-2">
        <span class="font-nav text-xs font-semibold text-stone-500">Showing ${start + 1}&ndash;${Math.min(start + perPage, approved.length)} of ${approved.length} reviews</span>
        <div class="flex items-center gap-2">
          <button type="button" onclick="slideReviews(-1)" aria-label="Previous reviews" class="w-9 h-9 rounded-full bg-white hover:bg-brand-900 text-brand-900 hover:text-white border border-stone-300 hover:border-brand-900 flex items-center justify-center transition-colors shadow-xs">
            <i data-lucide="chevron-left" class="w-4 h-4"></i>
          </button>
          <span class="font-nav text-xs font-bold text-brand-900 min-w-[44px] text-center">${state.reviewsPage + 1} / ${totalPages}</span>
          <button type="button" onclick="slideReviews(1)" aria-label="Next reviews" class="w-9 h-9 rounded-full bg-white hover:bg-brand-900 text-brand-900 hover:text-white border border-stone-300 hover:border-brand-900 flex items-center justify-center transition-colors shadow-xs">
            <i data-lucide="chevron-right" class="w-4 h-4"></i>
          </button>
        </div>
      </div>
    ` : "");
    refreshIcons();
  }

  window.slideReviews = function (dir) {
    state.reviewsPage = (state.reviewsPage || 0) + dir;
    renderReviewsSection();
  };

  window.setReviewRating = function (rating) {
    const val = Math.max(1, Math.min(5, Number(rating) || 5));
    const input = document.getElementById("review-rating-input");
    const label = document.getElementById("review-rating-label");
    const labels = { 1: "Poor", 2: "Fair", 3: "Good", 4: "Very Good", 5: "Excellent" };
    if (input) input.value = String(val);
    if (label) label.textContent = `${val} / 5 ${labels[val] || ""}`;
  };

  window.submitReview = async function (e) {
    e.preventDefault();
    const form = new FormData(e.target);
    const rev = {
      id: "rev-" + Date.now(),
      name: String(form.get("name") || "").trim() || (state.currentUser?.name || "Anonymous"),
      rating: Number(form.get("rating")) || 5,
      comment: String(form.get("comment") || "").trim(),
      status: "pending",
      date: new Date().toISOString().slice(0, 10)
    };
    if (!rev.comment) return;
    state.reviews.unshift(rev);
    await window.AR_API.saveReviews(state.reviews);
    updateAdminBadges();
    e.target.reset();
    setReviewRating(5);
    showToast("Review submitted for moderation.");
  };

  function renderHeroAnimations() {
    const pollen = document.getElementById("hero-pollen-layer");
    if (pollen && !pollen.dataset.ready) {
      pollen.dataset.ready = "1";
      pollen.innerHTML = Array.from({ length: 14 }, (_, i) => `<span class="pollen-dot" style="left:${(i * 7.3) % 100}%;top:${35 + ((i * 19) % 55)}%;width:${4 + (i % 5)}px;height:${4 + (i % 5)}px;animation-duration:${7 + (i % 6)}s;animation-delay:-${i * 0.9}s;"></span>`).join("");
    }
    const crops = document.getElementById("hero-swaying-crops");
    if (crops && !crops.dataset.ready) {
      crops.dataset.ready = "1";
      const swayClasses = ["sway-slow", "sway-medium", "sway-fast"];
      crops.innerHTML = Array.from({ length: 36 }, (_, i) => {
        const color = i % 3 === 0 ? "#f59e0b" : i % 2 === 0 ? "#d97706" : "#10b981";
        return `<svg viewBox="0 0 24 90" style="left:${(i / 35) * 100}%;height:${48 + (i % 5) * 14}px;" class="absolute bottom-0 w-5 -translate-x-1/2 ${swayClasses[i % 3]}"><path d="M12 90 Q10 50 12 10" stroke="${color}" stroke-width="2.2" fill="none"/><ellipse cx="12" cy="14" rx="4" ry="8" fill="${color}"/></svg>`;
      }).join("");
    }
  }

  function renderAll() {
    renderHeaderAndFooter();
    renderCategoriesUI();
    renderProducts();
    renderReviewsSection();
    setReviewRating(Number(document.getElementById("review-rating-input")?.value) || 5);
    renderHeroAnimations();
    updateCartBadge();
    updateAdminBadges();
    refreshIcons();
  }

  window.addEventListener("DOMContentLoaded", () => {
    loadSession();
    renderAll();
    hydrateFromBackend().then(() => {
      const params = new URLSearchParams(window.location.search);
      const sharedProdId = params.get("product");
      if (sharedProdId && state.products.some((p) => p.id === sharedProdId)) {
        openProductModal(sharedProdId);
      }
    });
  });
})();
