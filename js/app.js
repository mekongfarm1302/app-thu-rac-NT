// STATE MANAGEMENT
const state = {
  households: [],
  payments: [],
  settings: {},
  currentMonth: '',
  currentPage: 'dashboard',
  searchQuery: '',
  currentFilter: 'all',
  activePaymentHousehold: null
};

// INITIALIZE APP
document.addEventListener('DOMContentLoaded', async () => {
  // Set current month default to current year-month (e.g. 2026-06)
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  state.currentMonth = `${year}-${month}`;

  // Register PWA Service Worker (only if supported and not on local file)
  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    navigator.serviceWorker.register('./service-worker.js')
      .then(reg => console.log('Service Worker registered successfully', reg.scope))
      .catch(err => console.error('Service Worker registration failed', err));
  }

  // Open database and load initial data
  try {
    await db.open();
    await loadSettings();
    await loadData();
    initUI();
  } catch (err) {
    alert('Không thể khởi tạo cơ sở dữ liệu: ' + err.message);
  }
});

// LOAD SETTINGS FROM DB
async function loadSettings() {
  state.settings = await db.getSettings();
  
  // Fill Settings form fields
  document.getElementById('set-unit-name').value = state.settings.unitName;
  document.getElementById('set-collector-name').value = state.settings.collectorName;
  document.getElementById('set-hotline').value = state.settings.hotline;
  document.getElementById('set-footer').value = state.settings.receiptFooter;
  document.getElementById('set-default-fee').value = state.settings.defaultFee;
  document.getElementById('set-printer-width').value = state.settings.printerWidth;
  document.getElementById('set-printer-method').value = state.settings.printerMethod;

  // Set theme from saved preference (stored in localStorage for immediate load)
  const savedTheme = localStorage.getItem('theme') || 'light';
  document.documentElement.setAttribute('data-theme', savedTheme);
  document.getElementById('theme-toggle').value = savedTheme;
}

// LOAD DATA FOR CURRENT MONTH FROM DB
async function loadData() {
  state.households = await db.getAllHouseholds();
  state.payments = await db.getPaymentsByMonth(state.currentMonth);
}

// INITIALIZE UI ELEMENTS & EVENT BINDINGS
function initUI() {
  // Setup billing month inputs
  const monthInputs = ['dash-month', 'pay-month-filter', 'hist-month-filter'];
  monthInputs.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.value = state.currentMonth;
      el.addEventListener('change', async (e) => {
        state.currentMonth = e.target.value;
        // Sync all month selects
        monthInputs.forEach(mid => {
          document.getElementById(mid).value = state.currentMonth;
        });
        await loadData();
        renderDashboard();
        renderHouseholds();
        renderHistory();
      });
    }
  });

  // Nav Item Clicks
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const targetPage = item.getAttribute('data-page');
      switchPage(targetPage);
    });
  });

  // Theme Toggle
  document.getElementById('theme-toggle').addEventListener('change', (e) => {
    const theme = e.target.value;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  });

  // Settings Save Form
  document.getElementById('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const updatedSettings = {
      unitName: document.getElementById('set-unit-name').value,
      collectorName: document.getElementById('set-collector-name').value,
      hotline: document.getElementById('set-hotline').value,
      receiptFooter: document.getElementById('set-footer').value,
      defaultFee: parseFloat(document.getElementById('set-default-fee').value) || 0,
      printerWidth: document.getElementById('set-printer-width').value,
      printerMethod: document.getElementById('set-printer-method').value
    };

    await db.saveSettings(updatedSettings);
    state.settings = updatedSettings;
    alert('Lưu cài đặt thành công!');
    await loadData();
    renderDashboard();
    renderHouseholds();
  });

  // Database Reset button
  document.getElementById('btn-reset-db').addEventListener('click', async () => {
    const confirm1 = confirm('CẢNH BÁO: Hành động này sẽ xóa TOÀN BỘ dữ liệu hộ dân, lịch sử thu tiền và cấu hình. Bạn có chắc chắn muốn tiếp tục?');
    if (confirm1) {
      const confirm2 = confirm('Xác nhận lần cuối: Bạn thực sự muốn xóa hết dữ liệu? Hành động này không thể hoàn tác!');
      if (confirm2) {
        await db.clearAllData();
        alert('Đã xóa sạch cơ sở dữ liệu!');
        window.location.reload();
      }
    }
  });

  // Search input
  document.getElementById('search-households').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderHouseholds();
  });

  // Filter Buttons
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.currentFilter = btn.getAttribute('data-filter');
      renderHouseholds();
    });
  });

  // FAB Click (Add Household)
  document.getElementById('fab-add-household').addEventListener('click', () => {
    openHouseholdModal();
  });

  // Household Save Form
  document.getElementById('household-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const idVal = document.getElementById('h-id').value;
    const householdData = {
      name: document.getElementById('h-name').value.trim(),
      address: document.getElementById('h-address').value.trim(),
      phone: document.getElementById('h-phone').value.trim(),
      fee: parseFloat(document.getElementById('h-fee').value) || state.settings.defaultFee,
      notes: document.getElementById('h-notes').value.trim()
    };

    if (idVal) {
      // Edit
      householdData.id = parseInt(idVal);
      await db.updateHousehold(householdData);
    } else {
      // Add
      await db.addHousehold(householdData);
    }

    closeModal('modal-household');
    await loadData();
    renderDashboard();
    renderHouseholds();
  });

  // Household Delete button in edit
  document.getElementById('btn-delete-household').addEventListener('click', async () => {
    const idVal = document.getElementById('h-id').value;
    if (idVal) {
      const confirmDelete = confirm('Bạn có chắc chắn muốn xóa hộ dân này và toàn bộ lịch sử thanh toán liên quan?');
      if (confirmDelete) {
        await db.deleteHousehold(parseInt(idVal));
        closeModal('modal-household');
        await loadData();
        renderDashboard();
        renderHouseholds();
      }
    }
  });

  // Payment Submit Form
  document.getElementById('payment-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.activePaymentHousehold) return;

    // Get selected months (only the newly checked ones)
    const selectedMonthsInputs = Array.from(document.querySelectorAll('input[name="pay-months"]:checked'))
      .filter(input => !input.disabled);
    
    if (selectedMonthsInputs.length === 0) {
      alert('Vui lòng chọn ít nhất một tháng cần thu tiền!');
      return;
    }

    const payYear = document.getElementById('pay-year-label').textContent;
    const totalAmount = parseFloat(document.getElementById('pay-amount').value) || 0;
    const payDate = document.getElementById('pay-date').value;
    const collector = document.getElementById('pay-collector').value;

    const amountPerMonth = totalAmount / selectedMonthsInputs.length;
    const savedPayments = [];

    try {
      // Loop and save each payment
      for (const input of selectedMonthsInputs) {
        const monthCode = input.value;
        const billingMonth = `${payYear}-${monthCode}`;
        
        const payment = {
          householdId: state.activePaymentHousehold.id,
          billingMonth: billingMonth,
          amount: amountPerMonth,
          payDate: payDate,
          collector: collector,
          printed: false
        };

        const paymentId = await db.addPayment(payment);
        payment.id = paymentId;
        savedPayments.push(payment);
      }

      closeModal('modal-payment');
      await loadData();
      renderDashboard();
      renderHouseholds();
      renderHistory();

      // Check if clicked button was Confirm & Print
      const submitter = e.submitter;
      if (submitter && submitter.id === 'btn-confirm-print') {
        printReceipt(state.activePaymentHousehold, savedPayments);
      } else {
        alert(`Ghi nhận đóng tiền thành công cho ${selectedMonthsInputs.length} tháng!`);
      }
    } catch (err) {
      if (err.name === 'ConstraintError') {
        alert('Lỗi: Một trong những tháng bạn chọn đã được đóng tiền trước đó!');
      } else {
        alert('Lỗi khi ghi nhận đóng tiền: ' + err.message);
      }
    }
  });

  // Modal Closes
  document.querySelectorAll('.btn-close-modal').forEach(btn => {
    btn.addEventListener('click', () => {
      const modalId = btn.closest('.modal').id;
      closeModal(modalId);
    });
  });

  // Import Excel Button Click
  document.getElementById('btn-import-excel').addEventListener('click', () => {
    document.getElementById('excel-file-input').click();
  });

  // File Input Change (Excel Import)
  document.getElementById('excel-file-input').addEventListener('change', handleExcelImport);

  // Export Excel Button Click
  document.getElementById('btn-export-excel').addEventListener('click', exportToExcel);

  // Initial render
  switchPage('dashboard');
}

// SWITCH PAGE
function switchPage(pageId) {
  state.currentPage = pageId;
  
  // Update Navbar Active state
  document.querySelectorAll('.nav-item').forEach(item => {
    if (item.getAttribute('data-page') === pageId) {
      item.classList.add('active');
    } else {
      item.classList.remove('active');
    }
  });

  // Update Page visibility
  document.querySelectorAll('.page').forEach(page => {
    if (page.id === `page-${pageId}`) {
      page.classList.add('active');
    } else {
      page.classList.remove('active');
    }
  });

  // Call render handlers
  if (pageId === 'dashboard') renderDashboard();
  else if (pageId === 'households') renderHouseholds();
  else if (pageId === 'history') renderHistory();
}

// RENDER DASHBOARD
function renderDashboard() {
  const totalH = state.households.length;
  const paidH = state.payments.length;
  const unpaidH = totalH - paidH;
  
  // Calculate total revenue
  const totalRev = state.payments.reduce((sum, p) => sum + p.amount, 0);

  // Set values
  document.getElementById('dash-total-households').textContent = totalH;
  document.getElementById('dash-paid-count').textContent = paidH;
  document.getElementById('dash-unpaid-count').textContent = unpaidH;
  document.getElementById('dash-total-revenue').textContent = formatCurrency(totalRev);

  // Render billing month label
  const [y, m] = state.currentMonth.split('-');
  document.getElementById('dash-month-label').textContent = `Tháng ${m}/${y}`;

  // Progress Bar
  const pct = totalH > 0 ? Math.round((paidH / totalH) * 100) : 0;
  document.getElementById('dash-pct-label').textContent = `${pct}%`;
  document.getElementById('dash-progress-bar').style.width = `${pct}%`;
}

// RENDER HOUSEHOLDS LIST
function renderHouseholds() {
  const container = document.getElementById('households-list-container');
  container.innerHTML = '';

  // Get paid household IDs for current month
  const paidIds = new Set(state.payments.map(p => p.householdId));

  // Filter households based on search & filter
  const filtered = state.households.filter(h => {
    // 1. Text Search Filter
    const query = removeAccents(state.searchQuery.toLowerCase().trim());
    const nameMatch = removeAccents(h.name.toLowerCase()).includes(query);
    const addrMatch = removeAccents(h.address.toLowerCase()).includes(query);
    const phoneMatch = h.phone.includes(query);
    const matchSearch = nameMatch || addrMatch || phoneMatch;

    // 2. Status Category Filter
    const isPaid = paidIds.has(h.id);
    let matchFilter = true;
    if (state.currentFilter === 'paid') matchFilter = isPaid;
    if (state.currentFilter === 'unpaid') matchFilter = !isPaid;

    return matchSearch && matchFilter;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.109A11.386 11.386 0 0110.089 21c-2.316 0-4.445-.69-6.21-1.872v-.009c0-2.28 1.967-4.125 4.405-4.125.795 0 1.543.21 2.193.579M15 11.25a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zM19.5 7.5a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" /></svg>
        <p>Không có hộ dân nào khớp với điều kiện tìm kiếm.</p>
      </div>
    `;
    return;
  }

  filtered.forEach(h => {
    const isPaid = paidIds.has(h.id);
    const card = document.createElement('div');
    card.className = 'household-card';
    
    // Icon references
    const homeIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" /></svg>`;
    const phoneIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-1.514 2.018a14.996 14.996 0 01-6.757-6.757l2.018-1.514c.362-.272.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" /></svg>`;

    card.innerHTML = `
      <div class="h-info" onclick="openHouseholdModal(${h.id})">
        <div class="h-name">${h.name}</div>
        <div class="h-address">${homeIcon} ${h.address}</div>
        ${h.phone ? `<div class="h-phone">${phoneIcon} ${h.phone}</div>` : ''}
      </div>
      <div class="h-actions">
        <div class="h-fee">${formatCurrency(h.fee)}</div>
        ${isPaid 
          ? `<span class="badge badge-paid">Đã nộp</span>`
          : `<button class="btn btn-secondary action-btn-sm" onclick="openPaymentModal(${h.id})">Thu tiền</button>`
        }
      </div>
    `;
    container.appendChild(card);
  });
}

// RENDER LỊCH SỬ THU TIỀN
function renderHistory() {
  const container = document.getElementById('history-list-container');
  container.innerHTML = '';

  const totalCollected = state.payments.reduce((sum, p) => sum + p.amount, 0);
  document.getElementById('hist-total-collected').textContent = formatCurrency(totalCollected);

  if (state.payments.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" /></svg>
        <p>Thành phố chưa thu hóa đơn nào trong tháng này.</p>
      </div>
    `;
    return;
  }

  // Sort payments: newest payDate first
  const sortedPayments = [...state.payments].sort((a, b) => new Date(b.payDate) - new Date(a.payDate));

  sortedPayments.forEach(p => {
    const household = state.households.find(h => h.id === p.householdId);
    if (!household) return;

    const card = document.createElement('div');
    card.className = 'history-card';
    card.innerHTML = `
      <div class="hist-info">
        <div class="hist-name">${household.name}</div>
        <div class="hist-details">
          Số tiền: <strong>${formatCurrency(p.amount)}</strong><br>
          Ngày thu: ${formatDate(p.payDate)}<br>
          Người thu: ${p.collector}
        </div>
      </div>
      <div class="hist-actions">
        <button class="btn-icon-sm" onclick="reprintReceipt(${household.id}, ${p.id})" title="In lại hóa đơn">
          <svg viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0110.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0l.229 2.523a1.125 1.125 0 01-1.12 1.227H7.231c-.617 0-1.11-.483-1.12-1.1L5.86 18m11.8 0H6.34m0 0h11.32m-9.06-8.25l2.25 2.25m0 0l2.25-2.25m-2.25 2.25V3m6.75 2.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm0 3a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm-12-3a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm0 3a.75.75 0 11-1.5 0 .75.75 0 011.5 0z" /></svg>
        </button>
        <button class="btn-icon-sm danger" onclick="cancelPayment(${p.id})" title="Hủy thu tiền">
          <svg viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0M4.5 12h15" /></svg>
        </button>
      </div>
    `;
    container.appendChild(card);
  });
}

// OPEN ADD/EDIT HOUSEHOLD MODAL
function openHouseholdModal(id = null) {
  const modal = document.getElementById('modal-household');
  const title = document.getElementById('modal-h-title');
  const deleteBtn = document.getElementById('btn-delete-household');
  
  if (id) {
    // Edit Mode
    const h = state.households.find(item => item.id === id);
    if (!h) return;
    
    title.textContent = 'Sửa Thông Tin Hộ Dân';
    document.getElementById('h-id').value = h.id;
    document.getElementById('h-name').value = h.name;
    document.getElementById('h-address').value = h.address;
    document.getElementById('h-phone').value = h.phone || '';
    document.getElementById('h-fee').value = h.fee;
    document.getElementById('h-notes').value = h.notes || '';
    deleteBtn.style.display = 'block';
  } else {
    // Add Mode
    title.textContent = 'Thêm Hộ Dân Mới';
    document.getElementById('h-id').value = '';
    document.getElementById('household-form').reset();
    document.getElementById('h-fee').value = state.settings.defaultFee;
    deleteBtn.style.display = 'none';
  }

  openModal('modal-household');
}

// OPEN PAYMENT DIALOG
async function openPaymentModal(householdId) {
  const h = state.households.find(item => item.id === householdId);
  if (!h) return;

  state.activePaymentHousehold = h;

  document.getElementById('pay-h-name').textContent = h.name;
  document.getElementById('pay-h-address').textContent = h.address;
  document.getElementById('pay-collector').value = state.settings.collectorName;
  
  // Set date default to today (local YYYY-MM-DD)
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  document.getElementById('pay-date').value = `${y}-${m}-${d}`;

  // Update Year label
  document.getElementById('pay-year-label').textContent = y;

  // Query household payments to find already paid months of this year
  let householdPayments = [];
  try {
    householdPayments = await db.getPaymentsByHousehold(h.id);
  } catch (err) {
    console.error('Error fetching household payments:', err);
  }

  // Find paid months for current year
  const paidMonthsThisYear = new Set();
  householdPayments.forEach(p => {
    const [py, pm] = p.billingMonth.split('-');
    if (parseInt(py) === y) {
      paidMonthsThisYear.add(pm);
    }
  });

  // Generate 12 checkboxes for months 1-12
  const monthsGrid = document.getElementById('pay-months-grid');
  monthsGrid.innerHTML = '';

  for (let monthNum = 1; monthNum <= 12; monthNum++) {
    const monthCode = String(monthNum).padStart(2, '0');
    const billingMonthStr = `${y}-${monthCode}`;
    const isAlreadyPaid = paidMonthsThisYear.has(monthCode);
    const isCurrentActiveMonth = (billingMonthStr === state.currentMonth);

    const label = document.createElement('label');
    label.className = 'month-checkbox-label';
    if (isAlreadyPaid) {
      label.classList.add('already-paid');
    }
    
    // Create checkbox input
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = 'pay-months';
    input.value = monthCode;
    input.disabled = isAlreadyPaid;
    
    // Check if it's already paid, or if it's the current month (pre-select current month if unpaid)
    if (isAlreadyPaid) {
      input.checked = true;
      label.classList.add('checked');
    } else if (isCurrentActiveMonth) {
      input.checked = true;
      label.classList.add('checked');
    }

    label.appendChild(input);
    
    const textSpan = document.createElement('span');
    textSpan.innerHTML = `Tháng ${monthNum}<br><small style="font-size: 0.65rem; font-weight: normal; opacity: 0.85;">${isAlreadyPaid ? 'Đã đóng' : formatCurrency(h.fee).replace(' ₫', 'đ')}</small>`;
    label.appendChild(textSpan);

    // Event listener to style label on change and compute price
    input.addEventListener('change', () => {
      if (input.checked) {
        label.classList.add('checked');
      } else {
        label.classList.remove('checked');
      }
      updatePayAmount();
    });

    monthsGrid.appendChild(label);
  }

  // Update total amount based on selected months
  function updatePayAmount() {
    const checkedBoxes = Array.from(document.querySelectorAll('input[name="pay-months"]:checked'))
      .filter(input => !input.disabled); // Only count newly selected, not disabled (already paid)
    
    const fee = h.fee;
    const total = fee * checkedBoxes.length;
    document.getElementById('pay-amount').value = total;
  }

  updatePayAmount();
  openModal('modal-payment');
}

// CANCEL PAYMENT
async function cancelPayment(paymentId) {
  const confirmCancel = confirm('Bạn có chắc chắn muốn HỦY đóng tiền cho hóa đơn này không? Trạng thái hộ dân sẽ chuyển về Chưa thu.');
  if (confirmCancel) {
    await db.deletePayment(paymentId);
    await loadData();
    renderDashboard();
    renderHistory();
    renderHouseholds();
  }
}

// REPRINT RECEIPT
function reprintReceipt(householdId, paymentId) {
  const h = state.households.find(item => item.id === householdId);
  const p = state.payments.find(item => item.id === paymentId);
  if (h && p) {
    printReceipt(h, p);
  }
}

// PRINT RECEIPT FLOW
function printReceipt(household, paymentInput) {
  // If paymentInput is not an array, wrap it in an array
  const payments = Array.isArray(paymentInput) ? paymentInput : [paymentInput];
  
  // Sum total amount
  const totalAmount = payments.reduce((sum, p) => sum + p.amount, 0);
  
  // Format billing periods
  // Group by year to print compactly if same year
  // e.g. "Tháng 06, 07, 08 / 2026"
  // Let's sort payments by month ascending first
  const sorted = [...payments].sort((a, b) => a.billingMonth.localeCompare(b.billingMonth));
  
  const periodsByYear = {};
  sorted.forEach(p => {
    const [y, m] = p.billingMonth.split('-');
    if (!periodsByYear[y]) periodsByYear[y] = [];
    periodsByYear[y].push(m);
  });
  
  const periodStrings = Object.keys(periodsByYear).map(y => {
    const months = periodsByYear[y].join(', ');
    return `Tháng ${months}/${y}`;
  });
  const periodText = periodStrings.join('; ');

  const hotlineText = state.settings.hotline ? `<br>Hotline: ${state.settings.hotline}` : '';
  const printedWidth = state.settings.printerWidth === '80mm' ? '80mm' : '58mm';

  // Format Receipt for standard print preview
  const printArea = document.getElementById('print-area');
  printArea.innerHTML = `
    <div class="print-receipt" style="width: ${printedWidth}; max-width: ${printedWidth};">
      <div class="print-header">${state.settings.unitName}</div>
      <div class="print-subtitle">HOÁ ĐƠN THU TIỀN RÁC</div>
      <div class="print-divider"></div>
      <div class="print-row"><span class="label">Mã hộ:</span><span class="value">H-${household.id}</span></div>
      <div class="print-row"><span class="label">Chủ hộ:</span><span class="value">${household.name}</span></div>
      <div class="print-row"><span class="label">Địa chỉ:</span><span class="value">${household.address}</span></div>
      <div class="print-row"><span class="label">Kỳ thu:</span><span class="value">${periodText}</span></div>
      <div class="print-row bold"><span class="label">TỔNG TIỀN:</span><span class="value">${formatCurrency(totalAmount)}</span></div>
      <div class="print-divider"></div>
      <div class="print-row"><span class="label">Ngày thu:</span><span class="value">${formatDate(payments[0].payDate)}</span></div>
      <div class="print-row"><span class="label">Người thu:</span><span class="value">${payments[0].collector}</span></div>
      <div class="print-divider"></div>
      <div class="print-footer">
        ${state.settings.receiptFooter}
        ${hotlineText}
        <br>Cảm ơn quý khách hàng!
      </div>
    </div>
  `;

  // Check Printer Method
  if (state.settings.printerMethod === 'rawbt') {
    // Bluetooth RawBT App integration
    printWithRawBT(household, payments);
  } else {
    // Normal Browser Print
    window.print();
  }
}

// RAWBT PRINT METHOD (Unaccented POS text)
function printWithRawBT(household, paymentsInput) {
  const payments = Array.isArray(paymentsInput) ? paymentsInput : [paymentsInput];
  const totalAmount = payments.reduce((sum, p) => sum + p.amount, 0);

  const sorted = [...payments].sort((a, b) => a.billingMonth.localeCompare(b.billingMonth));
  const periodsByYear = {};
  sorted.forEach(p => {
    const [y, m] = p.billingMonth.split('-');
    if (!periodsByYear[y]) periodsByYear[y] = [];
    periodsByYear[y].push(m);
  });
  const periodStrings = Object.keys(periodsByYear).map(y => {
    const months = periodsByYear[y].join(', ');
    return `Thang ${months}/${y}`;
  });
  const periodText = periodStrings.join('; ');

  const unit = removeAccents(state.settings.unitName).toUpperCase();
  const name = removeAccents(household.name);
  const addr = removeAccents(household.address);
  const coll = removeAccents(payments[0].collector);
  const foot = removeAccents(state.settings.receiptFooter);
  const money = formatCurrency(totalAmount).replace(' ₫', ' VND').replace('đ', ' VND');

  // Build plain text invoice for thermal printers (32 chars wide for 58mm)
  let text = '';
  text += '--------------------------------\n';
  text += centerText(unit, 32) + '\n';
  text += centerText('HOA DON THU TIEN RAC', 32) + '\n';
  text += '--------------------------------\n';
  text += `Ma ho:   H-${household.id}\n`;
  text += `Chu ho:  ${name}\n`;
  text += `Dia chi: ${addr}\n`;
  text += `Ky thu:  ${periodText}\n`;
  text += `TONG:    ${money}\n`;
  text += '--------------------------------\n';
  text += `Ngay thu: ${formatDate(payments[0].payDate)}\n`;
  text += `Nguoi thu: ${coll}\n`;
  text += '--------------------------------\n';
  text += centerText(foot, 32) + '\n';
  if (state.settings.hotline) text += centerText(`Hotline: ${state.settings.hotline}`, 32) + '\n';
  text += '\n\n\n\n'; // Feed lines for paper tear-off

  // Encode to Base64
  const utf8Bytes = new TextEncoder().encode(text);
  let binaryString = '';
  for (let i = 0; i < utf8Bytes.length; i++) {
    binaryString += String.fromCharCode(utf8Bytes[i]);
  }
  const base64Data = btoa(binaryString);

  // Redirect to RawBT scheme
  const rawbtUrl = `rawbt:base64,${base64Data}`;
  window.location.href = rawbtUrl;
}

// Helper to center text for POS receipt printing
function centerText(text, width) {
  if (text.length >= width) return text.substring(0, width);
  const padLeft = Math.floor((width - text.length) / 2);
  const padRight = width - text.length - padLeft;
  return ' '.repeat(padLeft) + text + ' '.repeat(padRight);
}

// EXCEL IMPORT HANDLER
async function handleExcelImport(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (event) => {
    try {
      const data = new Uint8Array(event.target.result);
      const workbook = XLSX.read(data, { type: 'array' });
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      const json = XLSX.utils.sheet_to_json(sheet);

      if (json.length === 0) {
        alert('Lỗi: File Excel rỗng!');
        return;
      }

      // Map column headers intelligently
      const householdsList = [];
      const defaultFee = state.settings.defaultFee;

      json.forEach(row => {
        // Try different column names (accented, uppercase, clean)
        let name = '';
        let address = 'Không xác định';
        let phone = '';
        let fee = defaultFee;
        let notes = '';

        for (let key in row) {
          const normKey = removeAccents(key.toLowerCase().trim());
          if (normKey.includes('ten') || normKey.includes('chu ho') || normKey.includes('khach hang')) {
            name = row[key];
          } else if (normKey.includes('dia chi') || normKey.includes('noi o')) {
            address = row[key];
          } else if (normKey.includes('dien thoai') || normKey.includes('sdt') || normKey.includes('lien he')) {
            phone = String(row[key]);
          } else if (normKey.includes('tien') || normKey.includes('gia') || normKey.includes('phi')) {
            fee = parseFloat(row[key]) || defaultFee;
          } else if (normKey.includes('ghi chu') || normKey.includes('notes')) {
            notes = row[key];
          }
        }

        if (name && name.trim()) {
          householdsList.push({
            name: name.trim(),
            address: address.trim(),
            phone: phone.trim(),
            fee: fee,
            notes: notes.trim()
          });
        }
      });

      if (householdsList.length === 0) {
        alert('Lỗi: Không tìm thấy cột Tên Chủ Hộ hợp lệ trong file Excel. Vui lòng kiểm tra lại!');
        return;
      }

      const overwrite = confirm(`Đã đọc được danh sách ${householdsList.length} hộ dân. Bạn có muốn thêm vào danh sách hiện tại không?`);
      if (overwrite) {
        await db.importHouseholds(householdsList);
        alert(`Nhập thành công ${householdsList.length} hộ dân!`);
        await loadData();
        renderDashboard();
        renderHouseholds();
        switchPage('households');
      }
    } catch (err) {
      alert('Lỗi khi đọc file Excel: ' + err.message);
    }
    // Clear input
    e.target.value = '';
  };
  reader.readAsArrayBuffer(file);
}

// EXCEL EXPORT HANDLER
async function exportToExcel() {
  if (state.households.length === 0) {
    alert('Không có dữ liệu hộ dân để xuất!');
    return;
  }

  // Get current billing month paid mapping
  const paymentsMap = {};
  state.payments.forEach(p => {
    paymentsMap[p.householdId] = p;
  });

  // Prepare sheet rows
  const rows = state.households.map(h => {
    const p = paymentsMap[h.id];
    return {
      'Mã Hộ': `H-${h.id}`,
      'Tên Chủ Hộ': h.name,
      'Địa Chỉ': h.address,
      'Số Điện Thoại': h.phone || '',
      'Số Tiền Thu Mặc Định (đ)': h.fee,
      'Trạng Thái Thu': p ? 'ĐÃ ĐÓNG' : 'CHƯA ĐÓNG',
      'Số Tiền Đã Thu (đ)': p ? p.amount : 0,
      'Ngày Thu': p ? formatDate(p.payDate) : '',
      'Người Thu': p ? p.collector : '',
      'Ghi Chú': h.notes || ''
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Bao-Cao-Thu-Tien');

  // Trigger download
  const fileName = `Bao_Cao_Thu_Rac_${state.currentMonth}.xlsx`;
  XLSX.writeFile(workbook, fileName);
}

// GENERAL MODAL HELPERS
function openModal(id) {
  document.getElementById(id).classList.add('active');
}

function closeModal(id) {
  document.getElementById(id).classList.remove('active');
}

// UTILITY FORMATTERS
function formatCurrency(amount) {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`; // YYYY-MM-DD -> DD/MM/YYYY
  }
  return dateStr;
}

function removeAccents(str) {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9\s,.-]/g, ''); // Clean special chars for receipt
}
