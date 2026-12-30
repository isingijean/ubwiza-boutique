import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  LayoutDashboard,
  Package,
  PlusCircle,
  ArrowUpRight,
  ShoppingCart,
  History,
  Search,
  Camera,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  X,
  Plus,
  Minus,
  Trash2,
  Eye,
  EyeOff,
  RefreshCw,
  CreditCard,
  Smartphone,
  Banknote,
  TrendingUp,
  Box,
  Layers,
  ScanLine,
  ArrowDownRight,
  Filter,
  BarChart3,
  ClipboardList,
  MessageSquarePlus,
  CheckCheck,
  Send,
  Calendar,
  Tags,
  Trash,
  UserCircle,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import InstallAppButton from './components/InstallAppButton';
import { SyncStatusIndicator, useOfflineSync } from './sync/OfflineSync';

// Helper: Generate clean SVG data URL placeholders for boutique seed items
const makePlaceholder = (bg1, bg2, label, iconPath) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="320" height="320" rx="28" fill="url(#g)"/>
    <g transform="translate(110, 88) scale(4.1)" fill="none" stroke="rgba(255,255,255,0.92)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
      ${iconPath}
    </g>
    <text x="160" y="258" text-anchor="middle" fill="rgba(255,255,255,0.95)" font-family="system-ui, sans-serif" font-size="18" font-weight="600">${label}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const CATEGORIES = ['Dresses', 'Shoes', 'Handbags', 'Accessories', 'Tops', 'Trousers'];

const formatRWF = (amount) => `${Number(amount || 0).toLocaleString()} RWF`;

const env = import.meta.env;
const ASSET_URL = (env.VITE_ASSET_URL || (env.PROD ? 'https://ubwiza-boutique.onrender.com' : '')).replace(/\/$/, '');
const APP_NAME = env.VITE_APP_NAME || 'Ubwiza Boutique';
const assetUrl = (url) => {
  if (!url || url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) return url;
  const path = url.startsWith('/') ? url : '/' + url;
  return ASSET_URL + path;
};

// Utility: Client-side image compression via HTML Canvas
const compressImageFile = (file, maxSize = 600, quality = 0.78) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxSize) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          }
        } else {
          if (height > maxSize) {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

export default function Boutique({ user, api, onLogout, onUsers }) {
  // Navigation state
  const [activeTab, setActiveTab] = useState('dashboard');
  const isAdmin = user.role === 'admin';
  const sync = useOfflineSync();
  const boutiqueName = user.boutiqueName || 'Ubwiza Boutique';

  const [products, setProducts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [movements, setMovements] = useState([]);
  const [requests, setRequests] = useState([]);
  const [marketList, setMarketList] = useState([]);
  const [categories, setCategories] = useState([]);
  const cats = categories.length ? categories.map((c) => c.name) : CATEGORIES;
  const [newCategory, setNewCategory] = useState('');
  const [editModal, setEditModal] = useState(null); // { id, name, sku, category, size, color, costPrice, sellingPrice, lowStockThreshold }
  const load = async () => {
    const d = await api('/state').catch((error) => {
      showToast(error.message, 'error');
      return null;
    });
    if (!d) return;
    const productsData = Array.isArray(d.products) ? d.products : [];
    const transactionsData = Array.isArray(d.transactions) ? d.transactions : [];
    const movementsData = Array.isArray(d.movements) ? d.movements : [];
    const requestsData = Array.isArray(d.requests) ? d.requests : [];
    const marketListData = Array.isArray(d.marketList) ? d.marketList : [];
    const categoriesData = Array.isArray(d.categories) ? d.categories : [];

    setProducts(productsData.map((p) => ({ ...p, imageUrl: assetUrl(p.imageUrl) })));
    setTransactions(transactionsData.map((t) => ({
      ...t,
      items: Array.isArray(t.items) ? t.items.map((item) => ({ ...item, imageUrl: assetUrl(item.imageUrl) })) : [],
    })));
    setMovements(Array.isArray(d.movements) ? movementsData.map((m) => ({
      ...m,
      productImage: assetUrl(m.productImage),
    })) : []);
    setRequests(requestsData.map((r) => ({ ...r, imageUrl: assetUrl(r.imageUrl) })));
    setMarketList(marketListData.map((m) => ({ ...m, imageUrl: assetUrl(m.imageUrl) })));
    setCategories(categoriesData);
    if (d.marketSummary) setMarketSummary(d.marketSummary);
  };
  const handleAddCategory = async (e) => {
    e.preventDefault();
    if (await run('/categories', { name: newCategory }, 'Category added')) setNewCategory('');
  };
  const handleDeleteCategory = (id) => run(`/categories/${id}`, undefined, 'Category removed', 'DELETE');
  const openEditProduct = (p) => setEditModal({
    id: p.id, name: p.name, sku: p.sku, category: p.category || cats[0] || '', size: p.size || '',
    color: p.color || '', costPrice: p.costPrice ?? '', sellingPrice: p.sellingPrice ?? '',
    lowStockThreshold: p.lowStockThreshold ?? 2, imageUrl: ''
  });
  const handleEditProductField = (field, value) => setEditModal((prev) => ({ ...prev, [field]: value }));
  const handleSaveEditedProduct = async (e) => {
    e.preventDefault();
    const body = { ...editModal };
    if (!body.imageUrl) delete body.imageUrl;
    delete body.id;
    if (await run(`/products/${editModal.id}`, body, 'Product updated', 'PUT')) setEditModal(null);
  };
  const handleDeleteProduct = (p) => {
    if (!window.confirm(`Delete "${p.name}" permanently?`)) return;
    run(`/products/${p.id}`, undefined, 'Product deleted', 'DELETE');
  };
  const handleDeleteRequest = (id) => run(`/requests/${id}`, undefined, 'Request removed', 'DELETE');
  const handleDeleteTransaction = (id) => {
    if (!window.confirm(`Delete receipt ${id}? Stock will be returned to inventory.`)) return;
    run(`/transactions/${id}`, undefined, 'Receipt deleted', 'DELETE');
  };
  useEffect(() => { load().catch((e) => showToast(e.message, 'error')); }, []);
  // When a queued offline batch finishes syncing, reload from the server so
  // optimistic local edits are replaced with authoritative stock numbers.
  useEffect(() => {
    const refresh = () => { load().catch(() => {}); };
    window.addEventListener('ubwiza:sync-complete', refresh);
    return () => window.removeEventListener('ubwiza:sync-complete', refresh);
  }, []);
  useEffect(() => {
    if (!sync.online) showToast('You are offline — changes are saved locally and will sync automatically.', 'error');
  }, [sync.online]);
  const busy = useRef(false);
  const run = async (path, body, message, method = 'POST') => {
    if (busy.current) return null;
    busy.current = true;
    try {
      const r = await api(path, body, method);
      await load();
      if (message) showToast(message);
      return r;
    } catch (e) { showToast(e.message, 'error'); return null; }
    finally { busy.current = false; }
  };

  // Toast Notification
  const [toast, setToast] = useState(null);
  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3200);
  };

  // Image Zoom / Verification Modal
  const [zoomImage, setZoomImage] = useState(null);

  // Inventory Filters
  const [invSearch, setInvSearch] = useState('');
  const [invCategory, setInvCategory] = useState('All');

  // Adjust Stock Modal
  const [adjustModal, setAdjustModal] = useState(null); // { product, type: 'RETURN'|'DAMAGE', qty: 1, note: '' }

  // New Product Form State
  const [newProd, setNewProd] = useState({
    name: '',
    sku: '',
    category: 'Dresses',
    size: 'M',
    color: '',
    costPrice: '',
    sellingPrice: '',
    lowStockThreshold: 3,
    stockQuantity: 1,
    imageUrl: ''
  });
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState(null);
  const fileInputRef = useRef(null);

  // Restock State
  const [restockSearch, setRestockSearch] = useState('');
  const [selectedRestockProd, setSelectedRestockProd] = useState(null);
  const [restockQty, setRestockQty] = useState(5);
  const [restockNote, setRestockNote] = useState('');

  // POS State
  const [posSearch, setPosSearch] = useState('');
  const [posCategory, setPosCategory] = useState('All');
  const [cart, setCart] = useState([]);
  const [discount, setDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [snapModalOpen, setSnapModalOpen] = useState(false);
  const [snapResult, setSnapResult] = useState(null);
  const [snapLoading, setSnapLoading] = useState(false);

  // Reports Timeframe State
  const [reportPeriod, setReportPeriod] = useState('daily'); // 'daily' | 'weekly' | 'monthly' | 'all'
  const [reportEmail, setReportEmail] = useState('');
  const [reportSending, setReportSending] = useState(false);

  // Mobile Menu Drawer State
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Customer Requests Form State
  const [newReq, setNewReq] = useState({ name: '', category: 'Dresses', variant: '', note: '', imageUrl: '' });
  const reqFileInputRef = useRef(null);

  // Market / Restock List State
  const [marketFilter, setMarketFilter] = useState('ALL');
  const [marketMode, setMarketMode] = useState('existing'); // 'existing' | 'new'
  const [newMarketItem, setNewMarketItem] = useState({
    productId: '',
    name: '',
    category: 'Dresses',
    size: 'M',
    color: '',
    plannedQty: 5,
    unitCost: '',
    sellingPrice: '',
    note: ''
  });
  const [marketSummary, setMarketSummary] = useState({ proposedCount: 0, proposedCost: 0, approvedBudget: 0, actualSpend: 0, missedCount: 0 });
  // Off-list purchase recorded by the manager after returning from the market.
  const [offMarketMode, setOffMarketMode] = useState('existing');
  const [offMarketItem, setOffMarketItem] = useState({
    productId: '',
    name: '',
    category: 'Dresses',
    size: 'M',
    color: '',
    qty: 1,
    unitCost: '',
    sellingPrice: '',
    note: ''
  });

  // Computed Metrics
  const todayStats = useMemo(() => {
    const todayStr = new Date().toDateString();
    const todayTxns = transactions.filter((t) => new Date(t.date).toDateString() === todayStr);
    const revenue = todayTxns.reduce((sum, t) => sum + t.total, 0);
    const itemsSold = todayTxns.reduce(
      (sum, t) => sum + t.items.reduce((iSum, item) => iSum + item.qty, 0),
      0
    );
    const totalStock = products.reduce((sum, p) => sum + p.stockQuantity, 0);
    const lowStockCount = products.filter((p) => p.stockQuantity <= p.lowStockThreshold).length;
    return { revenue, itemsSold, totalStock, lowStockCount, txnCount: todayTxns.length };
  }, [products, transactions]);

  const smartInsights = useMemo(() => {
    const reorderAlerts = products
      .filter((p) => p.stockQuantity <= p.lowStockThreshold || (p.salesVelocity > 0 && p.stockQuantity / p.salesVelocity < 5))
      .slice(0, 4);
    const deadstockAlerts = products
      .filter((p) => p.daysSinceLastSale >= 30 && p.stockQuantity > 0)
      .slice(0, 3);
    return { reorderAlerts, deadstockAlerts };
  }, [products]);

  // Computed: Time-Based Activity Report Data
  const reportData = useMemo(() => {
    const now = new Date();
    const isInPeriod = (dateStr) => {
      if (reportPeriod === 'all') return true;
      const d = new Date(dateStr);
      if (reportPeriod === 'daily') {
        return d.toDateString() === now.toDateString();
      }
      if (reportPeriod === 'weekly') {
        return now.getTime() - d.getTime() <= 7 * 86400000;
      }
      if (reportPeriod === 'monthly') {
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      }
      return true;
    };

    const filteredTxns = transactions.filter((t) => isInPeriod(t.date));
    const filteredMoves = movements.filter((m) => isInPeriod(m.createdAt));

    const totalRevenue = filteredTxns.reduce((sum, t) => sum + t.total, 0);
    const totalItemsSold = filteredTxns.reduce(
      (sum, t) => sum + t.items.reduce((iSum, i) => iSum + i.qty, 0),
      0
    );

    // Estimate profit (revenue minus cost of goods sold)
    let totalCost = 0;
    const productSalesMap = {};
    filteredTxns.forEach((t) => {
      t.items.forEach((item) => {
        const prod = products.find((p) => p.id === item.productId);
        const cost = prod ? prod.costPrice : item.price * 0.6;
        totalCost += cost * item.qty;
        if (!productSalesMap[item.productId]) {
          productSalesMap[item.productId] = {
            productId: item.productId,
            name: item.name,
            imageUrl: item.imageUrl,
            qty: 0,
            revenue: 0
          };
        }
        productSalesMap[item.productId].qty += item.qty;
        productSalesMap[item.productId].revenue += item.price * item.qty;
      });
    });

    const estimatedProfit = Math.max(0, totalRevenue - totalCost);
    const topSelling = Object.values(productSalesMap).sort((a, b) => b.qty - a.qty).slice(0, 5);

    const movementSummary = {
      NEW: filteredMoves.filter((m) => m.type === 'NEW').reduce((s, m) => s + Math.abs(m.changeAmount), 0),
      RESTOCK: filteredMoves.filter((m) => m.type === 'RESTOCK').reduce((s, m) => s + Math.abs(m.changeAmount), 0),
      SALE: filteredMoves.filter((m) => m.type === 'SALE').reduce((s, m) => s + Math.abs(m.changeAmount), 0),
      RETURN: filteredMoves.filter((m) => m.type === 'RETURN').reduce((s, m) => s + Math.abs(m.changeAmount), 0),
      DAMAGE: filteredMoves.filter((m) => m.type === 'DAMAGE').reduce((s, m) => s + Math.abs(m.changeAmount), 0)
    };

    return {
      filteredTxns,
      filteredMoves,
      totalRevenue,
      totalItemsSold,
      estimatedProfit,
      topSelling,
      movementSummary
    };
  }, [transactions, movements, products, reportPeriod]);

  // Handler: Handle New Product Photo Upload + Simulated AI Auto-Tagging
  const handleProductPhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setNewProd((prev) => ({ ...prev, imageUrl: compressed }));
      triggerAiAutoTag(compressed, file.name);
    } catch {
      showToast('Could not process image. Please try again.', 'error');
    }
  };

  const triggerAiAutoTag = (imgUrl, fileName = '') => {
    setAiAnalyzing(true);
    setAiSuggestion(null);
    setTimeout(() => {
      const lower = fileName.toLowerCase();
      let suggestedCategory = 'Dresses';
      let suggestedColor = 'Rose Pink';
      if (lower.includes('shoe') || lower.includes('heel') || lower.includes('sneaker')) {
        suggestedCategory = 'Shoes';
        suggestedColor = 'Black';
      } else if (lower.includes('bag')) {
        suggestedCategory = 'Handbags';
        suggestedColor = 'Beige';
      } else if (lower.includes('ring') || lower.includes('ear') || lower.includes('gold')) {
        suggestedCategory = 'Accessories';
        suggestedColor = 'Gold';
      }

      const duplicate = products.find((p) => p.category === suggestedCategory);
      setAiSuggestion({
        category: suggestedCategory,
        color: suggestedColor,
        duplicate: duplicate || null
      });
      setNewProd((prev) => ({
        ...prev,
        category: suggestedCategory,
        color: prev.color || suggestedColor,
        sku: prev.sku || `${suggestedCategory.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`
      }));
      setAiAnalyzing(false);
      showToast('AI analyzed photo & suggested details!');
    }, 900);
  };

  // Handler: Save New Product
  const handleSaveNewProduct = async (e) => {
    e.preventDefault();
    if (!(await run('/products', newProd, 'Product registered'))) return;
    setNewProd({ name: '', sku: '', category: 'Dresses', size: 'M', color: '', costPrice: '', sellingPrice: '', lowStockThreshold: 3, stockQuantity: 1, imageUrl: '' });
    setAiSuggestion(null); setActiveTab('inventory');
  };
  const handleConfirmRestock = async (e) => {
    e.preventDefault();
    if (!selectedRestockProd) return;
    if (await run(`/products/${selectedRestockProd.id}/stock`, { type: 'RESTOCK', qty: restockQty, note: restockNote }, 'Stock added')) {
      setSelectedRestockProd(null); setRestockQty(5); setRestockNote('');
    }
  };
  const handleConfirmAdjust = async (e) => {
    e.preventDefault();
    const { product, type, qty, note } = adjustModal;
    if (await run(`/products/${product.id}/stock`, { type, qty, note }, 'Stock adjusted')) setAdjustModal(null);
  };

  // POS Cart Handlers
  const addToCart = (product) => {
    if (product.stockQuantity <= 0) {
      showToast('This item is out of stock!', 'error');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        if (existing.qty >= product.stockQuantity) {
          showToast(`Only ${product.stockQuantity} in stock!`, 'error');
          return prev;
        }
        return prev.map((c) => (c.product.id === product.id ? { ...c, qty: c.qty + 1 } : c));
      }
      return [...prev, { product, qty: 1, unitPrice: product.sellingPrice }];
    });
  };

  const updateCartPrice = (productId, newPrice) => {
    const parsed = Math.max(0, Number(newPrice) || 0);
    setCart((prev) =>
      prev.map((item) => (item.product.id === productId ? { ...item, unitPrice: parsed } : item))
    );
  };

  const updateCartQty = (productId, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const nextQty = item.qty + delta;
          if (nextQty > item.product.stockQuantity) {
            showToast(`Max stock reached (${item.product.stockQuantity})`, 'error');
            return item;
          }
          return { ...item, qty: nextQty };
        })
        .filter((item) => item.qty > 0)
    );
  };

  const cartSubtotal = cart.reduce((sum, i) => sum + (i.unitPrice ?? i.product.sellingPrice) * i.qty, 0);
  const cartTotal = Math.max(0, cartSubtotal - Number(discount || 0));

  const handleCompleteSale = async () => {
    if (!cart.length) return;
    const r = await run('/sales', { items: cart.map((c) => ({ productId: c.product.id, qty: c.qty, unitPrice: c.unitPrice })), discount, paymentMethod });
    if (r) { setCart([]); setDiscount(0); showToast(`Sale ${r.code} completed: ${formatRWF(r.total)}`); }
  };

  // Simulated Snap-to-Find Visual Search
  const handleSnapToFindUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSnapLoading(true);
    setSnapResult(null);
    await compressImageFile(file, 300, 0.7);
    setTimeout(() => {
      const available = products.filter((p) => p.stockQuantity > 0);
      const match = available[0] || products[0];
      setSnapResult({
        product: match,
        confidence: 96
      });
      setSnapLoading(false);
    }, 950);
  };

  // ==================== HANDLERS: CUSTOMER REQUESTS ====================
  const handleReqPhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 400, 0.75);
      setNewReq((prev) => ({ ...prev, imageUrl: compressed }));
    } catch {
      showToast('Could not process photo.', 'error');
    }
  };

  const handleAddRequest = async (e) => {
    e.preventDefault();
    if (await run('/requests', newReq, 'Request recorded')) setNewReq({ name: '', category: 'Dresses', variant: '', note: '', imageUrl: '' });
  };
  const handleIncrementRequest = (id) => run(`/requests/${id}/plus`, {}, 'Request count updated');
  const handleSendRequestToMarket = (r) => run(`/requests/${r.id}/market`, {}, 'Sent to Market List');
  const handleAddToMarketListFromProduct = (p, plannedQty = 5, note = 'Low stock alert') =>
    run('/market', { productId: p.id, plannedQty, note }, 'Added to Market List');
  const handleManualAddMarketItem = async (e) => {
    e.preventDefault();
    const body = { ...newMarketItem, productId: marketMode === 'existing' ? newMarketItem.productId : null };
    if (marketMode === 'existing' && !body.productId) return showToast('Please select a product.', 'error');
    if (await run('/market', body, 'Added to Market List'))
      setNewMarketItem({ productId: '', name: '', category: 'Dresses', size: 'M', color: '', plannedQty: 5, unitCost: '', sellingPrice: '', note: '' });
  };
  const handleUpdateMarketItemField = (id, field, value) =>
    setMarketList((prev) => prev.map((m) => (m.id === id ? { ...m, [field]: value } : m)));
  const handleApproveMarketItem = (item) => run('/market/approve', { items: [{ id: item.id }] }, 'Added to the official list');
  const handleApproveAllProposedMarket = () =>
    run('/market/approve', { items: marketList.filter((m) => m.status === 'PROPOSED').map((m) => ({ id: m.id })) }, 'All proposed items approved');
  const handleRecordMarketBought = (item) =>
    run('/market/outcome', { id: item.id, outcome: 'bought', actualQty: item.actualQty, unitCost: item.unitCost }, 'Purchase recorded');
  const handleRecordMarketMissed = (item) =>
    run('/market/outcome', { id: item.id, outcome: 'missed', actualQty: 0 }, 'Marked as missed at the market');
  const handleAddOffMarketPurchase = async (e) => {
    e.preventDefault();
    const body = {
      ...offMarketItem,
      productId: offMarketMode === 'existing' ? offMarketItem.productId : null
    };
    if (offMarketMode === 'existing' && !body.productId) return showToast('Please select a product.', 'error');
    if (await run('/market/offlist', body, 'Off-list purchase recorded'))
      setOffMarketItem({ productId: '', name: '', category: 'Dresses', size: 'M', color: '', qty: 1, unitCost: '', sellingPrice: '', note: '' });
  };
  const handleFinalizeMarketPurchases = (items) =>
    run('/market/finalize', items ? { items: items.map((m) => ({ id: m.id })) } : {}, 'Purchases applied to stock');
  const handleRemoveMarketItem = (id) => run(`/market/${id}`, undefined, 'Removed', 'DELETE');
  const handleSendReport = async () => {
    if (reportSending) return;
    setReportSending(true);
    try {
      const result = await api('/reports/email', { period: reportPeriod, email: reportEmail });
      showToast(`Report sent to ${result.recipient}`);
      setReportEmail('');
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setReportSending(false);
    }
  };

  // Filtered lists
  const filteredInventory = products.filter((p) => {
    const matchesCat = invCategory === 'All' || p.category === invCategory;
    const q = invSearch.toLowerCase();
    const matchesSearch =
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.color.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  const filteredPosProducts = products.filter((p) => {
    const matchesCat = posCategory === 'All' || p.category === posCategory;
    const q = posSearch.toLowerCase();
    const matchesSearch =
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.color.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'pos', label: 'POS / Sale', icon: ShoppingCart },
    { id: 'inventory', label: 'Inventory', icon: Package },
    { id: 'new-product', label: 'New Item', icon: PlusCircle },
    { id: 'restock', label: 'Restock', icon: ArrowUpRight, adminOnly: true },
    { id: 'market', label: 'Market List', icon: ClipboardList },
    { id: 'requests', label: 'Requests', icon: MessageSquarePlus },
    { id: 'categories', label: 'Categories', icon: Tags, adminOnly: true },
    { id: 'team', label: 'Team', icon: UserCircle, adminOnly: true },
    { id: 'history', label: 'Reports', icon: BarChart3, adminOnly: true },
    { id: 'profile', label: 'My Profile', icon: Lock },
  ];
  const visibleNavItems = navItems.filter((item) => isAdmin || !item.adminOnly);

  const pendingMarketCount = marketList.filter((m) => m.status === 'PROPOSED').length;
  const purchasedMarketCount = marketList.filter((m) => m.status === 'PURCHASED').length;

  const getStatusBadge = (p) => {
    if (p.stockQuantity <= 0) {
      return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">Out of Stock</span>;
    }
    if (p.stockQuantity <= p.lowStockThreshold) {
      return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">Low Stock</span>;
    }
    return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">In Stock</span>;
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col md:flex-row font-sans">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-64 bg-white border-r border-slate-200 p-5 shrink-0 sticky top-0 h-screen">
        <div className="flex items-center gap-3 mb-8 px-1">
          <img src={assetUrl('/logo.png')} alt={APP_NAME} className="h-16 w-full object-contain" />
        </div>

        <nav className="space-y-1.5 flex-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon size={18} />
                {item.label}
                {item.id === 'pos' && cart.length > 0 && (
                  <span className="ml-auto bg-indigo-600 text-white text-xs px-2 py-0.5 rounded-full">
                    {cart.reduce((s, c) => s + c.qty, 0)}
                  </span>
                )}
                {item.id === 'market' && pendingMarketCount > 0 && (
                  <span className="ml-auto bg-amber-500 text-white text-xs px-2 py-0.5 rounded-full">
                    {pendingMarketCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2">
          <SyncStatusIndicator />
          <InstallAppButton />
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-500">
          <div className="font-semibold text-slate-800 mb-0.5 text-sm">{boutiqueName}</div>
          <div className="font-semibold text-slate-700 mb-1">{user.username} ({user.role})</div>
          <button onClick={() => setActiveTab('profile')} className="mr-3 underline">My profile</button>
          <button onClick={onLogout} className="underline">Sign out</button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-2.5">
          <img src={assetUrl('/logo.png')} alt={APP_NAME} className="h-10 max-w-48 object-contain" />
        </div>
        <div className="flex items-center gap-2">
          <SyncStatusIndicator compact />
          <InstallAppButton compact />
          <button
            onClick={() => setActiveTab('profile')}
            className="p-2.5 rounded-xl bg-slate-100 text-slate-700"
            aria-label="My profile"
          >
            <UserCircle size={18} />
          </button>
          <button onClick={onLogout} className="text-xs underline">Sign out</button>
          <button
            onClick={() => setActiveTab('pos')}
            className="relative p-2.5 rounded-xl bg-indigo-50 text-indigo-700"
            aria-label="Open Cart"
          >
            <ShoppingCart size={18} />
            {cart.length > 0 && (
              <span className="absolute -top-1 -right-1 bg-indigo-600 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
                {cart.reduce((s, c) => s + c.qty, 0)}
              </span>
            )}
          </button>
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="p-2.5 rounded-xl bg-slate-100 text-slate-700"
            aria-label="Open Menu"
          >
            <Layers size={18} />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 p-4 md:p-8 pb-24 md:pb-8 max-w-7xl mx-auto w-full">
        {/* Toast Alert */}
        {toast && (
          <div
            className={`fixed top-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg text-sm font-medium border animate-bounce ${
              toast.type === 'error'
                ? 'bg-red-50 text-red-800 border-red-200'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            {toast.type === 'error' ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
            {toast.message}
          </div>
        )}

        {/* ==================== 1. DASHBOARD ==================== */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Dashboard</h2>
                <p className="text-sm text-slate-500">Today's boutique snapshot and smart inventory insights.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setActiveTab('pos')}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium flex items-center gap-2 shadow-sm"
                >
                  <ShoppingCart size={16} /> New Sale
                </button>
                <button
                  onClick={() => setActiveTab('new-product')}
                  className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-medium flex items-center gap-2"
                >
                  <PlusCircle size={16} /> Add Product
                </button>
                {isAdmin && (
                  <button
                    onClick={() => setActiveTab('restock')}
                    className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-medium flex items-center gap-2"
                  >
                    <ArrowUpRight size={16} /> Restock
                  </button>
                )}
              </div>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
                <div className="flex items-center justify-between text-slate-500 mb-2">
                  <span className="text-xs font-medium uppercase tracking-wider">Today's Sales</span>
                  <TrendingUp size={18} className="text-emerald-600" />
                </div>
                <div className="text-2xl font-bold text-slate-900">{formatRWF(todayStats.revenue)}</div>
                <p className="text-xs text-slate-500 mt-1">{todayStats.txnCount} transaction(s) today</p>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
                <div className="flex items-center justify-between text-slate-500 mb-2">
                  <span className="text-xs font-medium uppercase tracking-wider">Items Sold</span>
                  <ShoppingCart size={18} className="text-indigo-600" />
                </div>
                <div className="text-2xl font-bold text-slate-900">{todayStats.itemsSold}</div>
                <p className="text-xs text-slate-500 mt-1">Units checked out today</p>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
                <div className="flex items-center justify-between text-slate-500 mb-2">
                  <span className="text-xs font-medium uppercase tracking-wider">Total In Stock</span>
                  <Box size={18} className="text-blue-600" />
                </div>
                <div className="text-2xl font-bold text-slate-900">{todayStats.totalStock}</div>
                <p className="text-xs text-slate-500 mt-1">{products.length} unique products</p>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
                <div className="flex items-center justify-between text-slate-500 mb-2">
                  <span className="text-xs font-medium uppercase tracking-wider">Low Stock Alerts</span>
                  <AlertTriangle size={18} className="text-amber-500" />
                </div>
                <div className="text-2xl font-bold text-amber-600">{todayStats.lowStockCount}</div>
                <p className="text-xs text-slate-500 mt-1">Items needing restock</p>
              </div>
            </div>

            {/* Smart Insights Panel */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
                <div className="flex items-center gap-2 mb-4">
                  <div className="p-1.5 rounded-lg bg-amber-100 text-amber-700">
                    <AlertTriangle size={18} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-base">Dynamic Reorder Alerts</h3>
                    <p className="text-xs text-slate-500">Based on current stock & sales velocity</p>
                  </div>
                </div>
                <div className="space-y-3">
                  {smartInsights.reorderAlerts.length === 0 ? (
                    <p className="text-sm text-slate-500">All items are well stocked.</p>
                  ) : (
                    smartInsights.reorderAlerts.map((p) => {
                      const daysLeft = p.salesVelocity > 0 ? Math.ceil(p.stockQuantity / p.salesVelocity) : null;
                      return (
                        <div key={p.id} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            className="w-12 h-12 rounded-lg object-cover cursor-pointer"
                            onClick={() => setZoomImage(p)}
                          />
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm truncate">{p.name}</p>
                            <p className="text-xs text-amber-700">
                              {p.stockQuantity === 0
                                ? 'Out of stock — reorder immediately'
                                : `${p.stockQuantity} left${daysLeft ? ` (~${daysLeft} days left)` : ''}`}
                            </p>
                          </div>
                          <button
                            onClick={() => {
                              handleAddToMarketListFromProduct(p, Math.max(5, p.lowStockThreshold * 2), 'From Dashboard alert');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
                          >
                            + Market List
                          </button>
                          {isAdmin && (
                            <button
                              onClick={() => handleDeleteProduct(p)}
                              className="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
                <div className="flex items-center gap-2 mb-4">
                  <div className="p-1.5 rounded-lg bg-purple-100 text-purple-700">
                    <Sparkles size={18} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-base">Slow-Moving / Deadstock Warnings</h3>
                    <p className="text-xs text-slate-500">No sales in 30+ days — consider a markdown</p>
                  </div>
                </div>
                <div className="space-y-3">
                  {smartInsights.deadstockAlerts.length === 0 ? (
                    <p className="text-sm text-slate-500">No slow-moving stock detected.</p>
                  ) : (
                    smartInsights.deadstockAlerts.map((p) => (
                      <div key={p.id} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="w-12 h-12 rounded-lg object-cover cursor-pointer"
                          onClick={() => setZoomImage(p)}
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm truncate">{p.name}</p>
                          <p className="text-xs text-purple-700">
                            {p.daysSinceLastSale} days unsold • Suggested: 15% off
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-slate-600">{p.stockQuantity} in stock</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 2. INVENTORY ==================== */}
        {activeTab === 'inventory' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Products & Inventory</h2>
                <p className="text-sm text-slate-500">Click any photo to enlarge and verify details.</p>
              </div>
              {isAdmin && (
                <button
                  onClick={() => setActiveTab('new-product')}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium flex items-center gap-2 self-start"
                >
                  <PlusCircle size={16} /> Register New Product
                </button>
              )}
              {!isAdmin && (
                <button
                  onClick={() => setActiveTab('new-product')}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium flex items-center gap-2 self-start"
                >
                  <PlusCircle size={16} /> Register Item
                </button>
              )}
            </div>

            {/* Filters */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search by name, SKU, or color..."
                  value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex items-center gap-2">
                <Filter size={16} className="text-slate-400" />
                <select
                  value={invCategory}
                  onChange={(e) => setInvCategory(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="All">All Categories</option>
                  {cats.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500 uppercase">
                      <th className="py-3.5 px-4">Product</th>
                      <th className="py-3.5 px-4">Variant</th>
                      <th className="py-3.5 px-4">Cost / Selling</th>
                      <th className="py-3.5 px-4">Stock</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredInventory.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              onClick={() => setZoomImage(p)}
                              className="w-12 h-12 rounded-xl object-cover border border-slate-200 cursor-pointer hover:opacity-80"
                            />
                            <div>
                              <div className="font-semibold text-slate-900">{p.name}</div>
                              <div className="text-xs text-slate-500">{p.sku} • {p.category}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-xs mr-1">{p.size}</span>
                          <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-xs">{p.color}</span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{formatRWF(p.sellingPrice)}</div>
                          {isAdmin && <div className="text-xs text-slate-400">Cost: {formatRWF(p.costPrice)}</div>}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-800">{p.stockQuantity}</td>
                        <td className="py-3 px-4">{getStatusBadge(p)}</td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleAddToMarketListFromProduct(p, 5, 'Added from Inventory')}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
                            >
                              + Market
                            </button>
                            {isAdmin && (
                              <>
                                <button
                                  onClick={() => {
                                    setSelectedRestockProd(p);
                                    setActiveTab('restock');
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100"
                                >
                                  + Stock
                                </button>
                                <button
                                  onClick={() => setAdjustModal({ product: p, type: 'RETURN', qty: 1, note: '' })}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200"
                                >
                                  Adjust
                                </button>
                                <button
                                  onClick={() => openEditProduct(p)}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 text-xs font-semibold hover:bg-amber-100"
                                >
                                  Edit
                                </button>
                                <button
                                  onClick={() => handleDeleteProduct(p)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                                  title="Delete product"
                                >
                                  <Trash size={14} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 3. REGISTER NEW PRODUCT ==================== */}
        {activeTab === 'new-product' && (
          <div className="max-w-3xl mx-auto space-y-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">Register New Product</h2>
              <p className="text-sm text-slate-500">Take a photo or upload an image to enable visual verification & AI auto-tagging.</p>
            </div>

            <form onSubmit={handleSaveNewProduct} className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-6">
              {/* Photo Capture Section */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 items-start">
                <div className="sm:col-span-1">
                  <label className="block text-sm font-semibold mb-2">Product Photo</label>
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="aspect-square rounded-2xl border-2 border-dashed border-slate-300 hover:border-indigo-500 bg-slate-50 flex flex-col items-center justify-center cursor-pointer overflow-hidden relative transition-colors"
                  >
                    {newProd.imageUrl ? (
                      <img src={newProd.imageUrl} alt="Preview" className="w-full h-full object-cover" />
                    ) : (
                      <div className="text-center p-4 text-slate-500">
                        <Camera size={32} className="mx-auto mb-2 text-indigo-500" />
                        <span className="text-xs font-medium block">Tap to Take Photo</span>
                        <span className="text-[11px] text-slate-400">or upload from gallery</span>
                      </div>
                    )}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleProductPhotoUpload}
                      className="hidden"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2 space-y-3">
                  <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-100">
                    <div className="flex items-center gap-2 text-indigo-700 font-semibold text-sm mb-1">
                      <Sparkles size={16} /> AI Auto-Tagging & Duplicate Check
                    </div>
                    {aiAnalyzing ? (
                      <p className="text-xs text-indigo-600 flex items-center gap-2">
                        <RefreshCw size={14} className="animate-spin" /> Analyzing image colors, category & checking inventory...
                      </p>
                    ) : aiSuggestion ? (
                      <div className="text-xs text-slate-700 space-y-1.5">
                        <p>
                          Suggested Category: <strong>{aiSuggestion.category}</strong> • Dominant Color: <strong>{aiSuggestion.color}</strong>
                        </p>
                        {aiSuggestion.duplicate && (
                          <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-center gap-2">
                            <AlertTriangle size={14} />
                            <span>
                              Similar item found: <strong>{aiSuggestion.duplicate.name}</strong> ({aiSuggestion.duplicate.stockQuantity} in stock). Consider restocking instead of creating a duplicate!
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        Upload or snap a product photo and the system will automatically suggest category, color, SKU, and check for duplicates.
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Product Name *</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g., Linen Wrap Dress"
                        value={newProd.name}
                        onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">SKU (Auto or Manual)</label>
                      <input
                        type="text"
                        placeholder="e.g., DRS-WRP-M"
                        value={newProd.sku}
                        onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Category</label>
                  <select
                    value={newProd.category}
                    onChange={(e) => setNewProd({ ...newProd, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    {cats.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Size</label>
                  <input
                    type="text"
                    placeholder="M, 38, One Size"
                    value={newProd.size}
                    onChange={(e) => setNewProd({ ...newProd, size: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Color</label>
                  <input
                    type="text"
                    placeholder="e.g., Black"
                    value={newProd.color}
                    onChange={(e) => setNewProd({ ...newProd, color: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Initial Qty</label>
                  <input
                    type="number"
                    min="0"
                    value={newProd.stockQuantity}
                    onChange={(e) => setNewProd({ ...newProd, stockQuantity: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Cost Price (RWF)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="What you paid"
                    value={newProd.costPrice}
                    onChange={(e) => setNewProd({ ...newProd, costPrice: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Selling Price (RWF) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    placeholder="Customer price"
                    value={newProd.sellingPrice}
                    onChange={(e) => setNewProd({ ...newProd, sellingPrice: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Low-Stock Alert Level</label>
                  <input
                    type="number"
                    min="1"
                    value={newProd.lowStockThreshold}
                    onChange={(e) => setNewProd({ ...newProd, lowStockThreshold: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('inventory')}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm"
                >
                  Save Product to Inventory
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ==================== 4. RESTOCK (ADD QUANTITY) ==================== */}
        {activeTab === 'restock' && isAdmin && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">Restock Existing Item</h2>
              <p className="text-sm text-slate-500">Select a product using its photo to add new shipment quantity accurately.</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-4">
                <div className="relative">
                  <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search product by name, SKU, or color..."
                    value={restockSearch}
                    onChange={(e) => setRestockSearch(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {products
                    .filter((p) => {
                      const q = restockSearch.toLowerCase();
                      return (
                        p.name.toLowerCase().includes(q) ||
                        p.sku.toLowerCase().includes(q) ||
                        p.color.toLowerCase().includes(q)
                      );
                    })
                    .map((p) => {
                      const selected = selectedRestockProd?.id === p.id;
                      return (
                        <div
                          key={p.id}
                          onClick={() => setSelectedRestockProd(p)}
                          className={`p-3 rounded-2xl border flex items-center gap-3 cursor-pointer transition-all bg-white ${
                            selected ? 'border-indigo-600 ring-2 ring-indigo-100' : 'border-slate-200/80 hover:border-indigo-300'
                          }`}
                        >
                          <img src={p.imageUrl} alt={p.name} className="w-14 h-14 rounded-xl object-cover shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-sm truncate">{p.name}</p>
                            <p className="text-xs text-slate-500">{p.size} • {p.color}</p>
                            <p className="text-xs font-bold text-slate-700 mt-0.5">Current: {p.stockQuantity} in stock</p>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              <div>
                <form
                  onSubmit={handleConfirmRestock}
                  className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 sticky top-6 space-y-4"
                >
                  <h3 className="font-bold text-base">Restock Details</h3>
                  {selectedRestockProd ? (
                    <>
                      <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <img src={selectedRestockProd.imageUrl} alt="" className="w-14 h-14 rounded-xl object-cover" />
                        <div>
                          <p className="font-bold text-sm">{selectedRestockProd.name}</p>
                          <p className="text-xs text-slate-500">Current Stock: {selectedRestockProd.stockQuantity}</p>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">Quantity Received *</label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={restockQty}
                          onChange={(e) => setRestockQty(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">Supplier / Note</label>
                        <input
                          type="text"
                          placeholder="e.g., Batch #15 from Kigali market"
                          value={restockNote}
                          onChange={(e) => setRestockNote(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm"
                      >
                        Confirm Restock (+{Number(restockQty) || 0})
                      </button>
                    </>
                  ) : (
                    <p className="text-sm text-slate-400 py-6 text-center">
                      Select a product from the left to add stock quantity.
                    </p>
                  )}
                </form>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 5. POS / SALE (VISUAL VERIFICATION) ==================== */}
        {activeTab === 'pos' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Product Grid */}
            <div className="lg:col-span-2 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">Point of Sale</h2>
                  <p className="text-sm text-slate-500">Tap an item to add to cart. Click photos in cart to verify.</p>
                </div>
                <button
                  onClick={() => setSnapModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-sm font-semibold flex items-center gap-2 self-start"
                >
                  <ScanLine size={16} /> Snap-to-Find (AI)
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search by name, SKU, or color..."
                    value={posSearch}
                    onChange={(e) => setPosSearch(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <select
                  value={posCategory}
                  onChange={(e) => setPosCategory(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm"
                >
                  <option value="All">All Categories</option>
                  {cats.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {filteredPosProducts.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => addToCart(p)}
                    className={`bg-white rounded-2xl border p-3 flex flex-col cursor-pointer transition-all shadow-sm ${
                      p.stockQuantity <= 0
                        ? 'opacity-50 border-slate-200'
                        : 'border-slate-200/80 hover:border-indigo-400 hover:shadow-md'
                    }`}
                  >
                    <img src={p.imageUrl} alt={p.name} className="w-full aspect-square rounded-xl object-cover mb-2.5" />
                    <h4 className="font-semibold text-sm leading-tight line-clamp-1">{p.name}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">{p.size} • {p.color}</p>
                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100">
                      <span className="font-bold text-xs text-indigo-700">{formatRWF(p.sellingPrice)}</span>
                      <span className={`text-[11px] font-semibold ${p.stockQuantity <= p.lowStockThreshold ? 'text-amber-600' : 'text-emerald-600'}`}>
                        {p.stockQuantity} left
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Shopping Cart */}
            <div id="mobile-pos-cart" className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 h-fit sticky top-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-lg">Current Sale</h3>
                <span className="text-xs font-semibold text-slate-500">{cart.reduce((s, c) => s + c.qty, 0)} items</span>
              </div>

              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {cart.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-8">Tap products on the left to add them to the cart.</p>
                ) : (
                  cart.map(({ product, qty, unitPrice }) => {
                    const currentPrice = unitPrice ?? product.sellingPrice;
                    const isNegotiated = currentPrice !== product.sellingPrice;
                    return (
                      <div key={product.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
                        <div className="flex items-center gap-3">
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            onClick={() => setZoomImage(product)}
                            className="w-12 h-12 rounded-lg object-cover cursor-pointer shrink-0 border border-slate-200"
                            title="Click to enlarge & verify"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-xs truncate">{product.name}</p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {isNegotiated && (
                                <span className="text-[10px] text-slate-400 line-through">
                                  {formatRWF(product.sellingPrice)}
                                </span>
                              )}
                              <span className={`text-[10px] font-semibold ${isNegotiated ? 'text-amber-600' : 'text-slate-500'}`}>
                                {isNegotiated ? 'Negotiated' : 'Unit price'}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => updateCartQty(product.id, -1)}
                              className="w-6 h-6 rounded-lg bg-white border border-slate-200 flex items-center justify-center hover:bg-slate-100"
                            >
                              <Minus size={12} />
                            </button>
                            <span className="w-6 text-center text-xs font-bold">{qty}</span>
                            <button
                              onClick={() => updateCartQty(product.id, +1)}
                              className="w-6 h-6 rounded-lg bg-white border border-slate-200 flex items-center justify-center hover:bg-slate-100"
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 pl-15">
                          <label className="text-[11px] font-medium text-slate-500">Sale Price (RWF):</label>
                          <input
                            type="number"
                            min="0"
                            value={currentPrice}
                            onChange={(e) => updateCartPrice(product.id, e.target.value)}
                            className="w-28 px-2 py-1 rounded-lg bg-white border border-slate-200 text-right text-xs font-bold text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="space-y-3 pt-3 border-t border-slate-200">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Subtotal</span>
                  <span className="font-semibold">{formatRWF(cartSubtotal)}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-slate-500">Discount (RWF)</span>
                  <input
                    type="number"
                    min="0"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    className="w-24 px-2 py-1 rounded-lg border border-slate-200 text-right text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1.5">Payment Method</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'Cash', icon: Banknote },
                      { id: 'Mobile Money (MoMo)', icon: Smartphone },
                      { id: 'Card', icon: CreditCard }
                    ].map((pm) => {
                      const Icon = pm.icon;
                      return (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => setPaymentMethod(pm.id)}
                          className={`py-2 px-1 rounded-xl border text-[11px] font-semibold flex flex-col items-center gap-1 ${
                            paymentMethod === pm.id
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                              : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          <Icon size={14} />
                          <span>{pm.id === 'Mobile Money (MoMo)' ? 'MoMo' : pm.id}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex justify-between text-base font-bold pt-2 border-t border-slate-100">
                  <span>Total</span>
                  <span className="text-indigo-700">{formatRWF(cartTotal)}</span>
                </div>
                <button
                  disabled={cart.length === 0}
                  onClick={handleCompleteSale}
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-semibold text-sm shadow-sm transition-colors"
                >
                  Complete Sale
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 6. MARKET / RESTOCK SHOPPING LIST ==================== */}
        {activeTab === 'market' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Market / Restock List</h2>
                <p className="text-sm text-slate-500">
                  Propose items to buy at the market. An admin approval puts them on the official list; after the trip, record what was
                  bought or missed, and any purchase that was never on the list.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2 self-start">
                {isAdmin && pendingMarketCount > 0 && (
                  <button
                    onClick={handleApproveAllProposedMarket}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center gap-2 shadow-sm"
                  >
                    <CheckCheck size={18} /> Approve All Proposed ({pendingMarketCount})
                  </button>
                )}
                {isAdmin && purchasedMarketCount > 0 && (
                  <button
                    onClick={() => handleFinalizeMarketPurchases(marketList.filter((m) => m.status === 'PURCHASED'))}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center gap-2 shadow-sm"
                  >
                    <Box size={18} /> Finalize All Bought ({purchasedMarketCount})
                  </button>
                )}
              </div>
            </div>

            {/* Budget comparison */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
                <span className="text-xs font-medium text-slate-500 uppercase">Awaiting Approval</span>
                <div className="text-2xl font-bold text-amber-600 mt-1">{marketSummary.proposedCount}</div>
                <p className="text-xs text-slate-500 mt-1">Proposed cost: {formatRWF(marketSummary.proposedCost)}</p>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
                <span className="text-xs font-medium text-slate-500 uppercase">Approved Budget</span>
                <div className="text-2xl font-bold text-slate-900 mt-1">{formatRWF(marketSummary.approvedBudget)}</div>
                <p className="text-xs text-slate-500 mt-1">Admin-approved plan</p>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
                <span className="text-xs font-medium text-slate-500 uppercase">Actual Spend</span>
                <div className="text-2xl font-bold text-slate-900 mt-1">{formatRWF(marketSummary.actualSpend)}</div>
                <p className={`text-xs font-semibold mt-1 ${marketSummary.actualSpend > marketSummary.approvedBudget ? 'text-red-600' : 'text-emerald-600'}`}>
                  {marketSummary.actualSpend > marketSummary.approvedBudget ? 'Over' : 'Within'} budget by {formatRWF(Math.abs(marketSummary.actualSpend - marketSummary.approvedBudget))}
                </p>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
                <span className="text-xs font-medium text-slate-500 uppercase">Missed / Restocked</span>
                <div className="text-2xl font-bold text-slate-900 mt-1">{marketSummary.missedCount}</div>
                <p className="text-xs text-slate-500 mt-1">{marketList.filter((m) => m.status === 'RESTOCKED').length} applied to stock</p>
              </div>
            </div>

            {/* Status filter */}
            <div className="bg-white p-3 rounded-2xl border border-slate-200/80 shadow-sm flex flex-wrap items-center gap-2">
              {[['ALL', 'All'], ['PROPOSED', 'Proposed'], ['APPROVED', 'On List'], ['PURCHASED', 'Bought'], ['MISSED', 'Missed'], ['RESTOCKED', 'Restocked']].map(([f, label]) => (
                <button
                  key={f}
                  onClick={() => setMarketFilter(f)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                    marketFilter === f ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Quick Add to Market List */}
            <form onSubmit={handleManualAddMarketItem} className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-sm">Propose Item to Buy</h3>
                  <p className="text-xs text-slate-500">Proposals wait for admin approval before they are officially on the list.</p>
                </div>
                <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setMarketMode('existing')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${marketMode === 'existing' ? 'bg-white shadow-sm text-indigo-700' : 'text-slate-600'}`}
                  >
                    Existing Product
                  </button>
                  <button
                    type="button"
                    onClick={() => setMarketMode('new')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${marketMode === 'new' ? 'bg-white shadow-sm text-indigo-700' : 'text-slate-600'}`}
                  >
                    New Item
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                {marketMode === 'existing' ? (
                  <select
                    value={newMarketItem.productId}
                    onChange={(e) => setNewMarketItem({ ...newMarketItem, productId: e.target.value })}
                    className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">Select existing product...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.size} / {p.color}) — Stock: {p.stockQuantity}
                      </option>
                    ))}
                  </select>
                ) : (
                  <>
                    <input
                      type="text"
                      placeholder="New product name *"
                      value={newMarketItem.name}
                      onChange={(e) => setNewMarketItem({ ...newMarketItem, name: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                    <select
                      value={newMarketItem.category}
                      onChange={(e) => setNewMarketItem({ ...newMarketItem, category: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                    >
                      {cats.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </>
                )}

                <input
                  type="number"
                  min="1"
                  placeholder="Qty to buy"
                  value={newMarketItem.plannedQty}
                  onChange={(e) => setNewMarketItem({ ...newMarketItem, plannedQty: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
                >
                  + Propose to List
                </button>
              </div>
            </form>

            {/* Off-list purchase recorded after the market trip */}
            <form onSubmit={handleAddOffMarketPurchase} className="bg-white p-5 rounded-2xl border border-amber-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-sm">Bought at Market but Not on the List</h3>
                  <p className="text-xs text-slate-500">Record items you bought that were never proposed or approved.</p>
                </div>
                <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setOffMarketMode('existing')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${offMarketMode === 'existing' ? 'bg-white shadow-sm text-indigo-700' : 'text-slate-600'}`}
                  >
                    Existing Product
                  </button>
                  <button
                    type="button"
                    onClick={() => setOffMarketMode('new')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${offMarketMode === 'new' ? 'bg-white shadow-sm text-indigo-700' : 'text-slate-600'}`}
                  >
                    New Item
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                {offMarketMode === 'existing' ? (
                  <select
                    value={offMarketItem.productId}
                    onChange={(e) => setOffMarketItem({ ...offMarketItem, productId: e.target.value })}
                    className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">Select existing product...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.size} / {p.color})
                      </option>
                    ))}
                  </select>
                ) : (
                  <>
                    <input
                      type="text"
                      placeholder="Item name *"
                      value={offMarketItem.name}
                      onChange={(e) => setOffMarketItem({ ...offMarketItem, name: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                    <select
                      value={offMarketItem.category}
                      onChange={(e) => setOffMarketItem({ ...offMarketItem, category: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                    >
                      {cats.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </>
                )}
                <input
                  type="number"
                  min="1"
                  placeholder="Qty bought"
                  value={offMarketItem.qty}
                  onChange={(e) => setOffMarketItem({ ...offMarketItem, qty: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  type="number"
                  min="0"
                  placeholder="Unit cost paid"
                  value={offMarketItem.unitCost}
                  onChange={(e) => setOffMarketItem({ ...offMarketItem, unitCost: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  type="number"
                  min="0"
                  placeholder="Selling price (new items)"
                  value={offMarketItem.sellingPrice}
                  onChange={(e) => setOffMarketItem({ ...offMarketItem, sellingPrice: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold"
                >
                  Record Purchase
                </button>
              </div>
            </form>

            {/* Market List Items */}
            <div className="space-y-3">
              {marketList
                .filter((m) => marketFilter === 'ALL' || m.status === marketFilter)
                .map((item) => (
                  <div
                    key={item.id}
                    className={`bg-white p-4 rounded-2xl border shadow-sm flex flex-col sm:flex-row sm:items-center gap-4 ${
                      item.status === 'APPROVED'
                        ? 'border-emerald-200 bg-emerald-50/30'
                        : item.status === 'PURCHASED'
                        ? 'border-indigo-200 bg-indigo-50/30'
                        : item.status === 'MISSED'
                        ? 'border-red-200 bg-red-50/30'
                        : 'border-slate-200/80'
                    }`}
                  >
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      onClick={() => setZoomImage({ ...item, sku: item.isNewItem ? 'NEW' : 'EXISTING', sellingPrice: item.sellingPrice || 0 })}
                      className="w-16 h-16 rounded-xl object-cover border border-slate-200 cursor-pointer shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-bold text-sm">{item.name}</h4>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            item.isNewItem ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {item.isNewItem ? 'New Item' : 'Existing'}
                        </span>
                        {({
                          PROPOSED: 'bg-amber-100 text-amber-700',
                          APPROVED: 'bg-emerald-100 text-emerald-700',
                          PURCHASED: 'bg-indigo-100 text-indigo-700',
                          MISSED: 'bg-red-100 text-red-700',
                          RESTOCKED: 'bg-slate-100 text-slate-700'
                        })[item.status] && (
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            ({
                              PROPOSED: 'bg-amber-100 text-amber-700',
                              APPROVED: 'bg-emerald-100 text-emerald-700',
                              PURCHASED: 'bg-indigo-100 text-indigo-700',
                              MISSED: 'bg-red-100 text-red-700',
                              RESTOCKED: 'bg-slate-100 text-slate-700'
                            })[item.status]}`}>
                            {{
                              PROPOSED: 'Proposed — awaiting approval',
                              APPROVED: 'On the official list',
                              PURCHASED: 'Bought — awaiting restock',
                              MISSED: 'Missed at market',
                              RESTOCKED: 'Restocked'
                            }[item.status]}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {item.category} • {item.size} / {item.color} • {item.note}
                      </p>
                      <p className="text-xs text-slate-600 mt-1">
                        Plan: {item.plannedQty} × {formatRWF(item.plannedCost || item.unitCost || 0)} = {formatRWF(item.plannedQty * (item.plannedCost || item.unitCost || 0))}
                        {(item.status === 'PURCHASED' || item.status === 'RESTOCKED') && item.unitCost != null && (
                          <> • Actual: {item.actualQty} × {formatRWF(item.unitCost)} = {formatRWF(item.actualQty * item.unitCost)}</>
                        )}
                      </p>
                    </div>

                    {item.status === 'PROPOSED' && (
                      isAdmin ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            onClick={() => handleApproveMarketItem(item)}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
                          >
                            <CheckCircle2 size={14} /> Approve to List
                          </button>
                          <button
                            onClick={() => handleRemoveMarketItem(item.id)}
                            className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs font-semibold text-amber-700">Waiting for admin approval</span>
                      )
                    )}
                    {item.status === 'APPROVED' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500">Qty Bought</label>
                          <input
                            type="number"
                            min="0"
                            value={item.actualQty}
                            onChange={(e) => handleUpdateMarketItemField(item.id, 'actualQty', e.target.value)}
                            className="w-16 px-2 py-1.5 rounded-lg border border-slate-200 text-sm font-bold text-center"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500">Unit Cost Paid</label>
                          <input
                            type="number"
                            min="0"
                            value={item.unitCost}
                            onChange={(e) => handleUpdateMarketItemField(item.id, 'unitCost', e.target.value)}
                            className="w-24 px-2 py-1.5 rounded-lg border border-slate-200 text-sm text-right"
                          />
                        </div>
                        <button
                          onClick={() => handleRecordMarketBought(item)}
                          className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
                        >
                          <CheckCircle2 size={14} /> Bought
                        </button>
                        <button
                          onClick={() => handleRecordMarketMissed(item)}
                          className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold"
                        >
                          Missed
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => handleRemoveMarketItem(item.id)}
                            className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    )}
                    {item.status === 'PURCHASED' && (
                      isAdmin ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            onClick={() => handleFinalizeMarketPurchases([item])}
                            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
                          >
                            <Box size={14} /> Apply to Stock
                          </button>
                          <button
                            onClick={() => handleRemoveMarketItem(item.id)}
                            className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs font-semibold text-indigo-700">Awaiting admin restock</span>
                      )
                    )}
                    {item.status === 'MISSED' && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-red-600">Not available at the market</span>
                        {isAdmin && (
                          <button
                            onClick={() => handleRemoveMarketItem(item.id)}
                            className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    )}
                    {item.status === 'RESTOCKED' && (
                      <div className="text-right text-xs text-emerald-700 font-semibold">
                        +{item.actualQty} units restocked ({formatRWF(item.actualQty * (item.unitCost || 0))})
                      </div>
                    )}
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ==================== 7. CUSTOMER REQUESTS (MISSING / MOST-ASKED ITEMS) ==================== */}
        {activeTab === 'requests' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">Customer Requests</h2>
              <p className="text-sm text-slate-500">
                Record items customers ask for that you don't have in stock. High-demand items can be sent directly to your Market List.
              </p>
            </div>

            {/* Record New Request Form */}
            <form onSubmit={handleAddRequest} className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
              <h3 className="font-semibold text-sm">Record Requested Item</h3>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Item Name / Description *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Red Satin Slip Dress"
                    value={newReq.name}
                    onChange={(e) => setNewReq({ ...newReq, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Category</label>
                  <select
                    value={newReq.category}
                    onChange={(e) => setNewReq({ ...newReq, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    {cats.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Size / Color</label>
                  <input
                    type="text"
                    placeholder="e.g., M • Red"
                    value={newReq.variant}
                    onChange={(e) => setNewReq({ ...newReq, variant: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 items-center">
                <input
                  type="text"
                  placeholder="Optional note (e.g., customer phone or occasion)"
                  value={newReq.note}
                  onChange={(e) => setNewReq({ ...newReq, note: e.target.value })}
                  className="flex-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <button
                  type="button"
                  onClick={() => reqFileInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                >
                  <Camera size={14} /> {newReq.imageUrl ? 'Photo Attached' : 'Add Photo'}
                </button>
                <input
                  ref={reqFileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleReqPhotoUpload}
                  className="hidden"
                />
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
                >
                  Save Request
                </button>
              </div>
            </form>

            {/* Sorted Requests List */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[...requests]
                .sort((a, b) => b.count - a.count)
                .map((req) => (
                  <div key={req.id} className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex items-center gap-4">
                    <img src={req.imageUrl} alt={req.name} className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <h4 className="font-bold text-sm truncate">{req.name}</h4>
                      <p className="text-xs text-slate-500">{req.category} • {req.variant}</p>
                      {req.note && <p className="text-xs text-slate-400 truncate mt-0.5">{req.note}</p>}
                      <div className="flex items-center gap-2 mt-2">
                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold">
                          Asked {req.count}×
                        </span>
                        <button
                          onClick={() => handleIncrementRequest(req.id)}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold"
                        >
                          +1 Request
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => handleSendRequestToMarket(req)}
                            className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold flex items-center gap-1"
                          >
                            <Send size={11} /> {req.sentToMarket ? 'In Market List' : 'To Market List'}
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            onClick={() => handleDeleteRequest(req.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                            title="Delete request"
                          >
                            <Trash size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ==================== 8. CATEGORY MANAGEMENT (ADMIN) ==================== */}
        {activeTab === 'categories' && isAdmin && (
          <div className="max-w-3xl mx-auto space-y-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">Categories</h2>
              <p className="text-sm text-slate-500">Product categories used across inventory, requests, and the market list.</p>
            </div>
            <form onSubmit={handleAddCategory} className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col sm:flex-row gap-3 items-stretch">
              <input
                type="text"
                required
                maxLength={40}
                placeholder="New category name (e.g., Scarves)"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button type="submit" className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm">
                Add Category
              </button>
            </form>
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm divide-y divide-slate-100">
              {categories.map((c) => {
                const count = products.filter((p) => p.category === c.name).length;
                return (
                  <div key={c.id} className="flex items-center justify-between px-4 py-3">
                    <div>
                      <div className="font-semibold text-sm">{c.name}</div>
                      <div className="text-xs text-slate-500">{count} product(s) in inventory</div>
                    </div>
                    <button
                      onClick={() => handleDeleteCategory(c.id)}
                      className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50"
                      title="Remove category"
                    >
                      <Trash size={16} />
                    </button>
                  </div>
                );
              })}
              {categories.length === 0 && (
                <div className="px-4 py-6 text-sm text-slate-400 text-center">No categories yet.</div>
              )}
            </div>
          </div>
        )}

        {/* ==================== 9. TIME-BASED ACTIVITY REPORTS & HISTORY ==================== */}
        {activeTab === 'history' && isAdmin && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Activity Reports & History</h2>
                <p className="text-sm text-slate-500">Analyze daily, weekly, monthly, and all-time boutique performance.</p>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 self-start w-full sm:w-auto">
                <input
                  type="email"
                  value={reportEmail}
                  onChange={(e) => setReportEmail(e.target.value)}
                  placeholder="Custom email (optional)"
                  className="border border-slate-200 rounded-xl px-3 py-2 text-sm w-full sm:w-52"
                />
                <button
                  type="button"
                  onClick={handleSendReport}
                  disabled={reportSending}
                  className="bg-indigo-600 text-white rounded-xl px-3 py-2 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <Send size={13} /> {reportSending ? 'Sending...' : 'Email Report'}
                </button>
              </div>
              <div className="flex bg-white border border-slate-200 rounded-xl p-1 shadow-sm self-start">
                {[
                  { id: 'daily', label: 'Daily' },
                  { id: 'weekly', label: 'Weekly' },
                  { id: 'monthly', label: 'Monthly' },
                  { id: 'all', label: 'General' }
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setReportPeriod(tab.id)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                      reportPeriod === tab.id ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Calendar size={13} /> {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Period KPI Summary */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
                <span className="text-xs font-medium text-slate-500 uppercase">Revenue</span>
                <div className="text-xl font-bold text-slate-900 mt-1">{formatRWF(reportData.totalRevenue)}</div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
                <span className="text-xs font-medium text-slate-500 uppercase">Est. Profit</span>
                <div className="text-xl font-bold text-emerald-600 mt-1">{formatRWF(reportData.estimatedProfit)}</div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
                <span className="text-xs font-medium text-slate-500 uppercase">Transactions</span>
                <div className="text-xl font-bold text-indigo-600 mt-1">{reportData.filteredTxns.length}</div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
                <span className="text-xs font-medium text-slate-500 uppercase">Items Sold</span>
                <div className="text-xl font-bold text-slate-900 mt-1">{reportData.totalItemsSold}</div>
              </div>
            </div>

            {/* Movement Summary Pills */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold text-slate-500 uppercase mr-2">Stock Movements:</span>
              <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold">NEW: +{reportData.movementSummary.NEW}</span>
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">RESTOCK: +{reportData.movementSummary.RESTOCK}</span>
              <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold">SALE: -{reportData.movementSummary.SALE}</span>
              <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold">RETURN: +{reportData.movementSummary.RETURN}</span>
              <span className="px-3 py-1 rounded-full bg-red-50 text-red-700 text-xs font-semibold">DAMAGE: -{reportData.movementSummary.DAMAGE}</span>
            </div>

            {/* Top Selling Products */}
            {reportData.topSelling.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
                <h3 className="font-bold text-base mb-3">Top-Selling Products ({reportPeriod})</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {reportData.topSelling.map((item) => (
                    <div key={item.productId} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <img src={item.imageUrl} alt={item.name} className="w-11 h-11 rounded-lg object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm truncate">{item.name}</p>
                        <p className="text-xs text-slate-500">{item.qty} sold • {formatRWF(item.revenue)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Stock Movements Audit Log */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
                <h3 className="font-bold text-base mb-4">Stock Movement Audit Log</h3>
                <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                  {reportData.filteredMoves.length === 0 ? (
                    <p className="text-sm text-slate-400">No stock movements in this period.</p>
                  ) : (
                    reportData.filteredMoves.map((m) => (
                      <div key={m.id} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <img src={m.productImage} alt={m.productName} className="w-10 h-10 rounded-lg object-cover" />
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm truncate">{m.productName}</p>
                          <p className="text-xs text-slate-500">
                            {m.type} • {m.note} • {new Date(m.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${
                            m.changeAmount > 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {m.changeAmount > 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                          {m.changeAmount > 0 ? `+${m.changeAmount}` : m.changeAmount}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Completed Receipts */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
                <h3 className="font-bold text-base mb-4">Sales Receipts ({reportPeriod})</h3>
                <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                  {reportData.filteredTxns.length === 0 ? (
                    <p className="text-sm text-slate-400">No transactions recorded in this period.</p>
                  ) : (
                    reportData.filteredTxns.map((t) => (
                      <div key={t.id} className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-sm text-indigo-700">{t.id}</span>
                          <span className="text-xs text-slate-500">
                            {new Date(t.date).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 space-y-1">
                          {t.items.map((item, idx) => (
                            <div key={idx} className="flex justify-between">
                              <span>{item.qty}× {item.name}</span>
                              <span>{formatRWF(item.price * item.qty)}</span>
                            </div>
                          ))}
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-sm">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-xs font-medium">{t.paymentMethod}</span>
                            {isAdmin && (
                              <button
                                onClick={() => handleDeleteTransaction(t.id)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                                title="Delete receipt"
                              >
                                <Trash size={13} />
                              </button>
                            )}
                          </div>
                          <span className="font-bold text-slate-900">{formatRWF(t.total)}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 10. TEAM (MANAGER MANAGEMENT) ==================== */}
        {activeTab === 'team' && isAdmin && (
          <TeamTab api={api} currentUserId={user.id} boutiqueName={boutiqueName} />
        )}

        {/* ==================== 11. MY PROFILE ==================== */}
        {activeTab === 'profile' && (
          <ProfileTab user={user} api={api} onLogout={onLogout} boutiqueName={boutiqueName} />
        )}

        {/* Mobile Floating Quick-Jump to Cart Button (POS Only) */}
        {activeTab === 'pos' && cart.length > 0 && (
          <button
            onClick={() => {
              const el = document.getElementById('mobile-pos-cart');
              if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="lg:hidden fixed bottom-20 left-4 right-4 z-20 py-3.5 px-5 rounded-2xl bg-indigo-600 text-white shadow-xl flex items-center justify-between font-semibold text-sm active:scale-[0.98] transition-transform"
          >
            <span className="flex items-center gap-2">
              <ShoppingCart size={18} />
              {cart.reduce((s, c) => s + c.qty, 0)} item(s) in Cart
            </span>
            <span>{formatRWF(cartTotal)} • Checkout ↓</span>
          </button>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 flex justify-around py-1.5 z-30 shadow-[0_-2px_10px_rgba(0,0,0,0.04)]">
        {[
          { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
          { id: 'pos', label: 'Sale', icon: ShoppingCart },
          { id: 'inventory', label: 'Stock', icon: Package },
          { id: 'market', label: 'Market', icon: ClipboardList },
          { id: 'more', label: 'More', icon: Layers }
        ].map((item) => {
          const Icon = item.icon;
          const active = item.id === 'more' ? mobileMenuOpen : activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                if (item.id === 'more') {
                  setMobileMenuOpen(true);
                } else {
                  setActiveTab(item.id);
                }
              }}
              className={`relative flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl text-[11px] font-medium transition-colors ${
                active ? 'text-indigo-600 bg-indigo-50/70' : 'text-slate-500'
              }`}
            >
              <Icon size={20} />
              <span>{item.label}</span>
              {item.id === 'market' && pendingMarketCount > 0 && (
                <span className="absolute top-0.5 right-1.5 bg-amber-500 text-white text-[9px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
                  {pendingMarketCount}
                </span>
              )}
              {item.id === 'pos' && cart.length > 0 && (
                <span className="absolute top-0.5 right-1.5 bg-indigo-600 text-white text-[9px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
                  {cart.reduce((s, c) => s + c.qty, 0)}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Mobile "More" Menu Drawer */}
      {mobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/50 flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="bg-white w-full rounded-t-3xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">{APP_NAME} Menu</h3>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-full bg-slate-100 text-slate-600"
              >
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex items-center gap-3 p-3.5 rounded-2xl border text-sm font-semibold transition-all ${
                      active
                        ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                        : 'bg-slate-50 border-slate-100 text-slate-700'
                    }`}
                  >
                    <Icon size={18} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: IMAGE ZOOM / VISUAL VERIFICATION ==================== */}
      {zoomImage && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setZoomImage(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-sm w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative">
              <img src={zoomImage.imageUrl} alt={zoomImage.name} className="w-full aspect-square object-cover" />
              <button
                onClick={() => setZoomImage(null)}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4">
              <h3 className="font-bold text-lg">{zoomImage.name}</h3>
              <p className="text-sm text-slate-500">
                SKU: {zoomImage.sku} • Size: {zoomImage.size} • Color: {zoomImage.color}
              </p>
              <p className="font-bold text-indigo-700 mt-2">{formatRWF(zoomImage.sellingPrice)}</p>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: EDIT PRODUCT (ADMIN) ==================== */}
      {editModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-lg">Edit Product</h3>
              <button onClick={() => setEditModal(null)} className="text-slate-400 hover:text-slate-600">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveEditedProduct} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={editModal.name}
                  onChange={(e) => handleEditProductField('name', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">SKU</label>
                  <input
                    type="text"
                    value={editModal.sku}
                    onChange={(e) => handleEditProductField('sku', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Category</label>
                  <select
                    value={editModal.category}
                    onChange={(e) => handleEditProductField('category', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    {cats.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Size</label>
                  <input
                    type="text"
                    value={editModal.size}
                    onChange={(e) => handleEditProductField('size', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Color</label>
                  <input
                    type="text"
                    value={editModal.color}
                    onChange={(e) => handleEditProductField('color', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Cost Price (RWF)</label>
                  <input
                    type="number"
                    min="0"
                    value={editModal.costPrice}
                    onChange={(e) => handleEditProductField('costPrice', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Selling Price (RWF)</label>
                  <input
                    type="number"
                    min="0"
                    value={editModal.sellingPrice}
                    onChange={(e) => handleEditProductField('sellingPrice', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Low-Stock Alert Level</label>
                <input
                  type="number"
                  min="1"
                  value={editModal.lowStockThreshold}
                  onChange={(e) => handleEditProductField('lowStockThreshold', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditModal(null)}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button type="submit" className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: ADJUST STOCK (RETURN / DAMAGE) ==================== */}
      {adjustModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-lg">Adjust Stock</h3>
              <button onClick={() => setAdjustModal(null)} className="text-slate-400 hover:text-slate-600">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleConfirmAdjust} className="space-y-4">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50">
                <img src={adjustModal.product.imageUrl} alt="" className="w-12 h-12 rounded-lg object-cover" />
                <div>
                  <p className="font-semibold text-sm">{adjustModal.product.name}</p>
                  <p className="text-xs text-slate-500">Current Stock: {adjustModal.product.stockQuantity}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustModal({ ...adjustModal, type: 'RETURN' })}
                  className={`py-2.5 rounded-xl border text-xs font-bold ${
                    adjustModal.type === 'RETURN'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  + Customer Return
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustModal({ ...adjustModal, type: 'DAMAGE' })}
                  className={`py-2.5 rounded-xl border text-xs font-bold ${
                    adjustModal.type === 'DAMAGE'
                      ? 'border-red-600 bg-red-50 text-red-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  - Damaged / Lost
                </button>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Quantity</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={adjustModal.qty}
                  onChange={(e) => setAdjustModal({ ...adjustModal, qty: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Reason / Note</label>
                <input
                  type="text"
                  placeholder="Optional reason..."
                  value={adjustModal.note}
                  onChange={(e) => setAdjustModal({ ...adjustModal, note: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm"
              >
                Save Adjustment
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: SNAP-TO-FIND VISUAL SEARCH ==================== */}
      {snapModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-lg">
                <ScanLine className="text-indigo-600" size={20} /> Snap-to-Find (AI)
              </div>
              <button onClick={() => setSnapModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={20} />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Take or upload a photo of the item in your hand to instantly locate its matching SKU and stock count.
            </p>
            <label className="block w-full py-8 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/50 text-center cursor-pointer hover:bg-indigo-50">
              <Camera size={28} className="mx-auto text-indigo-600 mb-2" />
              <span className="text-sm font-semibold text-indigo-700 block">Snap or Upload Photo</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleSnapToFindUpload}
                className="hidden"
              />
            </label>

            {snapLoading && (
              <div className="text-center text-xs text-indigo-600 flex items-center justify-center gap-2">
                <RefreshCw size={14} className="animate-spin" /> Matching visual features...
              </div>
            )}

            {snapResult && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
                <div className="text-xs font-semibold text-emerald-700">
                  Match Found ({snapResult.confidence}% visual similarity)
                </div>
                <div className="flex items-center gap-3">
                  <img src={snapResult.product.imageUrl} alt="" className="w-14 h-14 rounded-lg object-cover" />
                  <div>
                    <p className="font-bold text-sm">{snapResult.product.name}</p>
                    <p className="text-xs text-slate-600">{formatRWF(snapResult.product.sellingPrice)} • {snapResult.product.stockQuantity} in stock</p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    addToCart(snapResult.product);
                    setSnapModalOpen(false);
                    showToast(`Added ${snapResult.product.name} to cart!`);
                  }}
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  Add Match to Cart
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Team Tab (manager management, admin-only) ───────────────────────────────
type Manager = { id: number; username: string; role: string; active: boolean };

function TeamTab({ api, currentUserId, boutiqueName }: {
  api: (path: string, body?: any, method?: string) => Promise<any>;
  currentUserId: number;
  boutiqueName: string;
}) {
  const [managers, setManagers]       = useState<Manager[]>([]);
  const [loading,  setLoading]        = useState(true);
  const [msg,      setMsg]            = useState<{ text: string; ok: boolean } | null>(null);
  const [form,     setForm]           = useState({ username: '', password: '', confirm: '' });
  const [editing,  setEditing]        = useState<Manager | null>(null);
  const [editPw,   setEditPw]         = useState('');
  const [confirmDelete, setConfirmDelete] = useState<Manager | null>(null);
  const [saving,   setSaving]         = useState(false);

  const toast = (text: string, ok = true) => {
    setMsg({ text, ok });
    setTimeout(() => setMsg(null), 4000);
  };

  const load = async () => {
    setLoading(true);
    try {
      const all: Manager[] = await api('/users');
      setManagers(all.filter((u) => u.role === 'manager'));
    } catch (e: any) { toast(e.message, false); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  // ── Add new manager ────────────────────────────────────────────────────────
  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password !== form.confirm) { toast('Passwords do not match', false); return; }
    if (form.password.length < 8) { toast('Password must be at least 8 characters', false); return; }
    setSaving(true);
    try {
      await api('/users', { username: form.username, password: form.password, role: 'manager' });
      toast(`Manager "${form.username}" added`);
      setForm({ username: '', password: '', confirm: '' });
      load();
    } catch (e: any) { toast(e.message, false); }
    finally { setSaving(false); }
  };

  // ── Toggle active/inactive ─────────────────────────────────────────────────
  const handleToggle = async (m: Manager) => {
    setSaving(true);
    try {
      await api('/users', { username: m.username, active: !m.active, role: 'manager' });
      toast(`${m.username} ${!m.active ? 'enabled' : 'disabled'}`);
      load();
    } catch (e: any) { toast(e.message, false); }
    finally { setSaving(false); }
  };

  // ── Save edit (password reset) ─────────────────────────────────────────────
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (editPw && editPw.length < 8) { toast('Password must be at least 8 characters', false); return; }
    setSaving(true);
    try {
      const body: any = { username: editing.username, role: 'manager', active: editing.active };
      if (editPw) body.password = editPw;
      await api('/users', body);
      toast(`${editing.username} updated`);
      setEditing(null); setEditPw('');
      load();
    } catch (e: any) { toast(e.message, false); }
    finally { setSaving(false); }
  };

  // ── Delete ─────────────────────────────────────────────────────────────────
  const handleDelete = async (m: Manager) => {
    setSaving(true);
    try {
      await api(`/users/${m.id}`, undefined, 'DELETE');
      toast(`${m.username} removed`);
      setConfirmDelete(null);
      load();
    } catch (e: any) { toast(e.message, false); }
    finally { setSaving(false); }
  };

  const inputCls = 'w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400';

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Team</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Manage the manager accounts for <strong>{boutiqueName}</strong>.
          Managers can sell, record requests, and propose market items.
        </p>
      </div>

      {/* Toast */}
      {msg && (
        <div className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium border ${
          msg.ok ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'
        }`}>
          {msg.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
          {msg.text}
        </div>
      )}

      {/* Manager list */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <span className="font-semibold text-slate-800">
            Managers <span className="text-slate-400 font-normal text-sm">({managers.length})</span>
          </span>
        </div>

        {loading ? (
          <div className="px-5 py-10 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <RefreshCw size={14} className="animate-spin" /> Loading…
          </div>
        ) : managers.length === 0 ? (
          <p className="px-5 py-8 text-sm text-slate-400 text-center">No managers yet. Add one below.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {managers.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-5 py-3.5">
                <div className="w-9 h-9 rounded-full bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0">
                  <UserCircle size={20} className="text-emerald-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm text-slate-800 truncate">{m.username}</p>
                  <span className={`text-xs font-medium ${m.active ? 'text-emerald-600' : 'text-slate-400'}`}>
                    {m.active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Edit / reset password */}
                  <button
                    onClick={() => { setEditing(m); setEditPw(''); }}
                    className="p-2 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
                    title="Edit / reset password"
                  >
                    <Lock size={15} />
                  </button>
                  {/* Enable / disable */}
                  <button
                    onClick={() => handleToggle(m)}
                    disabled={saving}
                    className={`p-2 rounded-lg transition-colors ${
                      m.active
                        ? 'text-slate-400 hover:text-amber-600 hover:bg-amber-50'
                        : 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50'
                    }`}
                    title={m.active ? 'Disable account' : 'Enable account'}
                  >
                    {m.active ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  {/* Delete */}
                  <button
                    onClick={() => setConfirmDelete(m)}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                    title="Remove manager"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Add new manager */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
        <div className="flex items-center gap-2 mb-5">
          <PlusCircle size={16} className="text-indigo-500" />
          <h3 className="font-bold text-slate-800">Add Manager</h3>
        </div>
        <form onSubmit={handleAdd} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Username</label>
            <input
              className={inputCls} required
              placeholder="e.g. marie"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Password</label>
              <input
                type="password" className={inputCls} required minLength={8}
                placeholder="8+ characters"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Confirm Password</label>
              <input
                type="password" className={inputCls} required
                placeholder="Repeat password"
                value={form.confirm}
                onChange={(e) => setForm({ ...form, confirm: e.target.value })}
              />
            </div>
          </div>
          {form.confirm && form.password !== form.confirm && (
            <p className="text-xs text-red-500">Passwords do not match.</p>
          )}
          <button
            type="submit"
            disabled={saving || !form.username || form.password.length < 8 || form.password !== form.confirm}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2"
          >
            <Plus size={15} /> Add Manager
          </button>
        </form>
      </div>

      {/* Edit modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setEditing(null)}>
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-800">Edit — {editing.username}</h3>
              <button onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Reset Password <span className="text-slate-400 font-normal">(leave blank to keep current)</span></label>
                <input
                  type="password" className={inputCls} minLength={8}
                  placeholder="New password (8+ characters)"
                  value={editPw}
                  onChange={(e) => setEditPw(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={saving || (editPw.length > 0 && editPw.length < 8)}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold"
                >
                  Save
                </button>
                <button type="button" onClick={() => setEditing(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50">
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setConfirmDelete(null)}>
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                <Trash2 size={18} className="text-red-600" />
              </div>
              <div>
                <h3 className="font-bold text-slate-800">Remove Manager?</h3>
                <p className="text-sm text-slate-500">This will permanently delete <strong>{confirmDelete.username}</strong>.</p>
              </div>
            </div>
            <div className="flex gap-2 mt-4">
              <button
                onClick={() => handleDelete(confirmDelete)}
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-semibold"
              >
                {saving ? 'Removing…' : 'Remove'}
              </button>
              <button onClick={() => setConfirmDelete(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Password strength helper ────────────────────────────────────────────────
function passwordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: '' };
  let score = 0;
  if (pw.length >= 8)  score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { score, label: 'Weak',   color: 'bg-red-500' };
  if (score <= 2) return { score, label: 'Fair',   color: 'bg-amber-400' };
  if (score <= 3) return { score, label: 'Good',   color: 'bg-yellow-400' };
  if (score <= 4) return { score, label: 'Strong', color: 'bg-emerald-500' };
  return { score, label: 'Very Strong', color: 'bg-emerald-600' };
}

// ─── Profile Tab ─────────────────────────────────────────────────────────────
function ProfileTab({ user, api, onLogout, boutiqueName }: {
  user: any;
  api: (path: string, body?: any, method?: string) => Promise<any>;
  onLogout: () => void;
  boutiqueName: string;
}) {
  const [currentPw, setCurrentPw]   = useState('');
  const [newPw,     setNewPw]       = useState('');
  const [confirmPw, setConfirmPw]   = useState('');
  const [showCur,   setShowCur]     = useState(false);
  const [showNew,   setShowNew]     = useState(false);
  const [showCon,   setShowCon]     = useState(false);
  const [saving,    setSaving]      = useState(false);
  const [msg,       setMsg]         = useState<{ text: string; ok: boolean } | null>(null);

  const strength   = passwordStrength(newPw);
  const mismatch   = confirmPw.length > 0 && newPw !== confirmPw;
  const sameAsCur  = newPw.length > 0 && newPw === currentPw;
  const canSubmit  = currentPw && newPw.length >= 8 && newPw === confirmPw && !sameAsCur;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSaving(true); setMsg(null);
    try {
      const res = await api('/profile/password', { currentPassword: currentPw, newPassword: newPw }, 'PUT');
      setMsg({ text: res.message || 'Password changed successfully', ok: true });
      setCurrentPw(''); setNewPw(''); setConfirmPw('');
    } catch (err: any) {
      setMsg({ text: err.message || 'Failed to change password', ok: false });
    } finally {
      setSaving(false);
    }
  };

  const roleBadge: Record<string, string> = {
    admin:      'bg-indigo-100 text-indigo-700',
    manager:    'bg-emerald-100 text-emerald-700',
    superadmin: 'bg-purple-100 text-purple-700',
  };

  const inputCls = 'w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 pr-10';

  return (
    <div className="max-w-lg mx-auto space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight">My Profile</h2>
        <p className="text-sm text-slate-500 mt-0.5">View your account details and change your password.</p>
      </div>

      {/* Account card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
            <UserCircle size={32} className="text-indigo-400" />
          </div>
          <div>
            <p className="font-bold text-slate-900 text-lg leading-tight">{user.username}</p>
            {boutiqueName && (
              <p className="text-sm text-slate-500">{boutiqueName}</p>
            )}
            <span className={`inline-block mt-1 text-xs font-semibold px-2.5 py-0.5 rounded-full ${roleBadge[user.role] || 'bg-slate-100 text-slate-600'}`}>
              {user.role}
            </span>
          </div>
        </div>

        <hr className="border-slate-100" />

        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-xs text-slate-400 uppercase font-medium mb-0.5">Username</p>
            <p className="font-semibold text-slate-800">{user.username}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase font-medium mb-0.5">Role</p>
            <p className="font-semibold text-slate-800 capitalize">{user.role}</p>
          </div>
          {boutiqueName && (
            <div className="col-span-2">
              <p className="text-xs text-slate-400 uppercase font-medium mb-0.5">Boutique</p>
              <p className="font-semibold text-slate-800">{boutiqueName}</p>
            </div>
          )}
        </div>
      </div>

      {/* Change password card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
        <div className="flex items-center gap-2 mb-5">
          <Lock size={16} className="text-indigo-500" />
          <h3 className="font-bold text-slate-800">Change Password</h3>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Current password */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Current Password</label>
            <div className="relative">
              <input
                type={showCur ? 'text' : 'password'}
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                placeholder="Enter current password"
                className={inputCls}
                autoComplete="current-password"
                required
              />
              <button type="button" onClick={() => setShowCur(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                {showCur ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {/* New password */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">New Password</label>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="At least 8 characters"
                className={`${inputCls} ${sameAsCur ? 'border-amber-400 focus:ring-amber-400' : ''}`}
                autoComplete="new-password"
                minLength={8}
                required
              />
              <button type="button" onClick={() => setShowNew(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                {showNew ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            {/* Strength meter */}
            {newPw.length > 0 && (
              <div className="mt-2 space-y-1">
                <div className="flex gap-1 h-1.5">
                  {[1,2,3,4,5].map((n) => (
                    <div key={n} className={`flex-1 rounded-full transition-colors ${n <= strength.score ? strength.color : 'bg-slate-200'}`} />
                  ))}
                </div>
                <p className={`text-xs font-medium ${strength.score <= 2 ? 'text-amber-600' : 'text-emerald-600'}`}>
                  {strength.label}
                </p>
              </div>
            )}
            {sameAsCur && (
              <p className="mt-1 text-xs text-amber-600">New password must differ from current.</p>
            )}
          </div>

          {/* Confirm password */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Confirm New Password</label>
            <div className="relative">
              <input
                type={showCon ? 'text' : 'password'}
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                placeholder="Repeat new password"
                className={`${inputCls} ${mismatch ? 'border-red-400 focus:ring-red-400' : ''}`}
                autoComplete="new-password"
                required
              />
              <button type="button" onClick={() => setShowCon(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                {showCon ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            {mismatch && (
              <p className="mt-1 text-xs text-red-500">Passwords do not match.</p>
            )}
            {!mismatch && confirmPw.length > 0 && newPw === confirmPw && (
              <p className="mt-1 text-xs text-emerald-600 flex items-center gap-1">
                <ShieldCheck size={12} /> Passwords match
              </p>
            )}
          </div>

          {/* Feedback */}
          {msg && (
            <div className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium ${
              msg.ok
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-red-50 text-red-700 border border-red-200'
            }`}>
              {msg.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
              {msg.text}
            </div>
          )}

          <button
            type="submit"
            disabled={!canSubmit || saving}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {saving ? (
              <>
                <RefreshCw size={14} className="animate-spin" /> Saving…
              </>
            ) : (
              <>
                <Lock size={14} /> Update Password
              </>
            )}
          </button>
        </form>
      </div>

      {/* Danger zone */}
      <div className="bg-white rounded-2xl border border-red-100 shadow-sm p-5">
        <p className="text-xs font-semibold text-slate-500 uppercase mb-3">Session</p>
        <button
          onClick={onLogout}
          className="w-full py-2.5 rounded-xl border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50 transition-colors"
        >
          Sign out of this device
        </button>
      </div>
    </div>
  );
}
