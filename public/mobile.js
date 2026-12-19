let currentMobileTransactions = [];
let currentMobileFilter = 'all';
let currentMobileProjections = null;
let currentManualHorizon = 6;
let currentReportHorizon = 6;
let selectedMobileYear = new Date().getFullYear();
let selectedMobileMonth = new Date().getMonth() + 1;

const MOBILE_MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const MOBILE_MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function formatEuro(val) {
  return `€ ${Number(val || 0).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function evaluateLocalHealth(income, expenses) {
  const net = income - expenses;
  const savingsRate = income > 0 ? (net / income) * 100 : (expenses > 0 ? -100 : 0);
  if (income <= 0 && expenses <= 0) {
    return { status: 'neutral', label: 'Sem base', savingsRate: 0 };
  }
  if (net < 0) {
    return { status: 'critical', label: 'Crítica', savingsRate };
  }
  if (savingsRate >= 20) {
    return { status: 'healthy', label: 'Saudável', savingsRate };
  }
  return { status: 'warning', label: 'Atenção', savingsRate };
}

function getRecurringTotalsFromState() {
  if (currentMobileProjections && currentMobileProjections.summary) {
    return {
      recIncome: Number(currentMobileProjections.summary.monthlyRecurringIncome || 0),
      recExpenses: Number(currentMobileProjections.summary.monthlyRecurringExpenses || 0)
    };
  }
  const recs = currentMobileTransactions.filter(t => t.isRecurring || t.status === 'Recurring');
  return {
    recIncome: recs.filter(t => t.kind === 'income').reduce((acc, t) => acc + Number(t.amount || 0), 0),
    recExpenses: recs.filter(t => t.kind === 'expense').reduce((acc, t) => acc + Number(t.amount || 0), 0)
  };
}

function populateMobileMonthSelector() {
  const sel = document.getElementById('mobile-month-selector');
  if (!sel) return;
  const now = new Date();
  const baseKey = now.getFullYear() * 12 + now.getMonth();
  const options = [];
  for (let offset = -3; offset <= 12; offset++) {
    const key = baseKey + offset;
    const y = Math.floor(key / 12);
    const m = (key % 12) + 1;
    const tag = offset === 0 ? ' (Atual)' : (offset > 0 ? ' (Projeção)' : '');
    options.push(`<option value="${y}-${String(m).padStart(2, '0')}">${MOBILE_MONTH_SHORT[m - 1]} ${y}${tag}</option>`);
  }
  sel.innerHTML = options.join('');
  sel.value = `${selectedMobileYear}-${String(selectedMobileMonth).padStart(2, '0')}`;
  updateHomePeriodLabel();
}

function updateHomePeriodLabel() {
  const label = document.getElementById('home-period-label');
  if (!label) return;
  const now = new Date();
  const curKey = now.getFullYear() * 12 + now.getMonth();
  const selKey = selectedMobileYear * 12 + (selectedMobileMonth - 1);
  if (selKey === curKey) label.textContent = 'ESTE MÊS';
  else if (selKey > curKey) label.textContent = 'PROJEÇÃO FUTURA';
  else label.textContent = 'HISTÓRICO';
}

function formatMobileAmount(amount, type) {
  const val = Number(amount).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${type === 'income' ? '+' : '-'} € ${val}`;
}

function formatMobileDate(dateStr, source) {
  const d = new Date(dateStr);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  const dateFormatted = isToday ? 'Hoje' : d.toLocaleDateString('pt-PT', { day: '2-digit', month: 'short' });
  return `${dateFormatted}, ${time} · ${source || 'Manual'}`;
}

function mobileTransactionRowMarkup(t) {
  const isIncome = t.kind === 'income';
  const isRecurring = Boolean(t.isRecurring || t.status === 'Recurring');
  const icon = isIncome ? '↗' : '↘';
  const amountStr = formatMobileAmount(t.amount, t.kind);
  const recBadge = isRecurring ? `<span class="recurring-badge">↻ Mensal</span>` : '';
  return `<article class="mobile-transaction ${t.kind}" data-id="${t.id}">
    <span class="trans-icon" style="${isIncome ? 'background:#e4f2e8;color:#278260' : 'background:#fbede5;color:#d87657'}">${icon}</span>
    <div class="tx-desc">
      <strong>${t.description}${recBadge}</strong>
      <small>${formatMobileDate(t.occurredOn, t.source)}</small>
    </div>
    <b class="${t.kind}">${amountStr}</b>
    <div class="mobile-tx-actions">
      <button class="mobile-tx-menu-btn" title="Opções" onclick="window.toggleMobileMenu(event, this)">⋮</button>
      <div class="mobile-tx-menu">
        <button class="mobile-tx-view" onclick="window.openMobileViewModal('${t.id}')"><i data-lucide="eye" style="width:14px; height:14px; margin-right:4px;"></i> Detalhes</button>
        <button class="mobile-tx-edit" onclick="window.openMobileEditModal('${t.id}')"><i data-lucide="pencil" style="width:14px; height:14px; margin-right:4px;"></i> Editar</button>
        <button class="mobile-tx-delete danger" onclick="window.deleteMobileTransaction('${t.id}')"><i data-lucide="trash-2" style="width:14px; height:14px; margin-right:4px;"></i> Excluir</button>
      </div>
    </div>
  </article>`;
}

function updateManualProjectionPreview() {
  const amountEl = document.getElementById('manual-amount');
  const kindEl = document.getElementById('manual-kind');
  const recEl = document.getElementById('manual-recurring');
  const badgeEl = document.getElementById('manual-health-badge');
  const baseEl = document.getElementById('manual-proj-base');
  const monthlyEl = document.getElementById('manual-proj-monthly');
  const deltaEl = document.getElementById('manual-proj-monthly-delta');
  const accLabelEl = document.getElementById('manual-proj-acc-label');
  const accEl = document.getElementById('manual-proj-acc');
  const rateEl = document.getElementById('manual-proj-rate');
  const barEl = document.getElementById('manual-proj-bar');
  const commitEl = document.getElementById('manual-proj-commit');
  const noteEl = document.getElementById('manual-proj-note');

  if (!badgeEl || !monthlyEl) return;

  const { recIncome, recExpenses } = getRecurringTotalsFromState();
  const baseNet = recIncome - recExpenses;
  const amount = Math.max(0, parseFloat(amountEl?.value) || 0);
  const kind = kindEl?.value || 'expense';
  const isRecurring = Boolean(recEl?.checked);
  const months = currentManualHorizon;

  if (baseEl) {
    baseEl.textContent = `Base fixa: ${formatEuro(recIncome)} rec. · ${formatEuro(recExpenses)} desp.`;
  }
  if (accLabelEl) accLabelEl.textContent = `Acumulado (${months}m)`;

  let simIncome = recIncome;
  let simExpenses = recExpenses;
  let accTotal = baseNet * months;
  let thisMonthNet = baseNet;

  if (amount > 0) {
    if (isRecurring) {
      if (kind === 'income') simIncome += amount;
      else simExpenses += amount;
      const simNet = simIncome - simExpenses;
      thisMonthNet = simNet;
      accTotal = simNet * months;
    } else {
      const signed = kind === 'income' ? amount : -amount;
      thisMonthNet = baseNet + signed;
      accTotal = (baseNet * months) + signed;
    }
  }

  const simMonthlyNet = simIncome - simExpenses;
  const health = evaluateLocalHealth(simIncome, simExpenses);
  const commitPct = simIncome > 0 ? Math.round((simExpenses / simIncome) * 100) : (simExpenses > 0 ? 100 : 0);

  badgeEl.className = `health-badge ${health.status}`;
  badgeEl.textContent = health.label;

  monthlyEl.textContent = formatEuro(isRecurring ? simMonthlyNet : thisMonthNet);
  monthlyEl.style.color = (isRecurring ? simMonthlyNet : thisMonthNet) < 0 ? '#b91c1c' : '#0a1d16';

  if (deltaEl) {
    if (amount <= 0) {
      deltaEl.textContent = 'Sem alteração';
    } else if (isRecurring) {
      const diff = kind === 'income' ? amount : -amount;
      deltaEl.textContent = `${diff >= 0 ? '+' : ''}${formatEuro(diff)} / mês`;
    } else {
      deltaEl.textContent = `Só este mês (depois ${formatEuro(baseNet)}/mês)`;
    }
  }

  if (accEl) {
    accEl.textContent = formatEuro(accTotal);
    accEl.style.color = accTotal < 0 ? '#b91c1c' : '#197a57';
  }
  if (rateEl) {
    rateEl.textContent = simIncome > 0 ? `Margem: ${health.savingsRate.toFixed(0)}%` : 'Margem: —';
  }
  if (barEl) {
    barEl.style.width = `${Math.max(0, Math.min(100, commitPct))}%`;
    barEl.className = health.status === 'critical' ? 'critical' : (health.status === 'warning' ? 'warning' : '');
  }
  if (commitEl) commitEl.textContent = `${Math.min(999, commitPct)}%`;

  if (noteEl) {
    if (simIncome <= 0 && simExpenses <= 0) {
      noteEl.textContent = 'Ainda não tem receitas recorrentes registadas. Ative "Lançamento recorrente" numa receita (ex.: salário) para ativar projeções futuras.';
    } else if (amount <= 0) {
      noteEl.textContent = `Com as suas recorrências atuais, a sobra estimada é ${formatEuro(baseNet)}/mês (${formatEuro(baseNet * months)} em ${months} meses).`;
    } else if (isRecurring && kind === 'income') {
      noteEl.textContent = `Ótimo! Esta receita fixa aumenta a sua margem para ${formatEuro(simMonthlyNet)}/mês e totaliza ${formatEuro(accTotal)} em ${months} meses.`;
    } else if (isRecurring && kind === 'expense') {
      if (simMonthlyNet < 0) {
        noteEl.textContent = `Atenção: com esta despesa recorrente, o seu orçamento mensal fica negativo em ${formatEuro(simMonthlyNet)} (${formatEuro(accTotal)} em ${months} meses).`;
      } else if (health.status === 'warning') {
        noteEl.textContent = `Com esta despesa recorrente, sobram ${formatEuro(simMonthlyNet)}/mês (margem de ${health.savingsRate.toFixed(0)}%, abaixo dos 20% ideais). Em ${months} meses: ${formatEuro(accTotal)}.`;
      } else {
        noteEl.textContent = `Saúde financeira saudável: sobram ${formatEuro(simMonthlyNet)}/mês (${health.savingsRate.toFixed(0)}% de margem). Em ${months} meses acumula ${formatEuro(accTotal)}.`;
      }
    } else if (kind === 'expense') {
      if (thisMonthNet < 0) {
        noteEl.textContent = `Esta despesa pontual deixa este mês em ${formatEuro(thisMonthNet)}. Nos próximos meses retoma a base fixa de ${formatEuro(baseNet)}/mês.`;
      } else {
        noteEl.textContent = `Despesa pontual: reduz o saldo deste mês para ${formatEuro(thisMonthNet)}. Nos meses seguintes mantém ${formatEuro(baseNet)}/mês.`;
      }
    } else {
      noteEl.textContent = `Receita pontual: eleva o saldo deste mês para ${formatEuro(thisMonthNet)}. Acumulado em ${months} meses: ${formatEuro(accTotal)}.`;
    }
  }
}

function updateModalProjectionPreview() {
  const form = document.getElementById('mobile-entry-form');
  const badgeEl = document.getElementById('modal-health-badge');
  const noteEl = document.getElementById('modal-proj-note');
  if (!form || !badgeEl || !noteEl) return;

  const { recIncome, recExpenses } = getRecurringTotalsFromState();
  const baseNet = recIncome - recExpenses;
  const amount = Math.max(0, parseFloat(form.querySelector('[name="amount"]')?.value) || 0);
  const kind = form.querySelector('[name="type"]')?.value || 'expense';
  const isRecurring = Boolean(form.querySelector('[name="isRecurring"]')?.checked);

  let simIncome = recIncome;
  let simExpenses = recExpenses;
  if (amount > 0 && isRecurring) {
    if (kind === 'income') simIncome += amount;
    else simExpenses += amount;
  }
  const health = evaluateLocalHealth(simIncome, simExpenses);
  badgeEl.className = `health-badge ${health.status}`;
  badgeEl.textContent = health.label;

  if (amount <= 0) {
    noteEl.textContent = `Base fixa atual: ${formatEuro(baseNet)}/mês (${formatEuro(recIncome)} rec. − ${formatEuro(recExpenses)} desp.).`;
  } else if (isRecurring) {
    const newNet = simIncome - simExpenses;
    noteEl.textContent = `Com esta recorrência: ${formatEuro(newNet)}/mês (${formatEuro(newNet * 6)} em 6 meses).`;
  } else {
    const signed = kind === 'income' ? amount : -amount;
    noteEl.textContent = `Este mês: ${formatEuro(baseNet + signed)} · Meses seguintes: ${formatEuro(baseNet)}/mês.`;
  }
}

function renderMobileProjections(proj) {
  const netEl = document.getElementById('mob-proj-net');
  const healthEl = document.getElementById('mob-proj-health');
  const incEl = document.getElementById('mob-proj-rec-inc');
  const expEl = document.getElementById('mob-proj-rec-exp');
  const listEl = document.getElementById('mobile-recurring-list');
  const timelineEl = document.getElementById('mobile-projection-timeline');

  if (!netEl || !timelineEl) return;

  if (!proj || proj.error || !proj.summary) {
    if (listEl) listEl.innerHTML = '<p class="empty-muted">Sem dados de projeção.</p>';
    timelineEl.innerHTML = '<p class="empty-muted">Sem dados de projeção.</p>';
    return;
  }

  const s = proj.summary;
  netEl.textContent = `${formatEuro(s.monthlyRecurringNet)} / mês`;
  netEl.style.color = s.monthlyRecurringNet < 0 ? '#b91c1c' : '#0a1d16';
  if (healthEl && s.health) {
    healthEl.className = `health-badge ${s.health.status}`;
    healthEl.textContent = s.health.label;
  }
  if (incEl) incEl.textContent = formatEuro(s.monthlyRecurringIncome);
  if (expEl) expEl.textContent = formatEuro(s.monthlyRecurringExpenses);

  if (listEl) {
    const items = proj.recurringItems || [];
    listEl.innerHTML = items.length ? items.map(t => {
      const isInc = t.kind === 'income';
      return `<div class="recurring-mini-item">
        <div>
          <strong>${t.description}</strong>
          <small>${t.category || 'Outros'} · Todos os meses</small>
        </div>
        <b class="${t.kind}">${isInc ? '+' : '-'} ${formatEuro(t.amount)}</b>
      </div>`;
    }).join('') : '<p class="empty-muted">Ainda sem lançamentos recorrentes. Ative a opção "Lançamento recorrente" ao adicionar um movimento.</p>';
  }

  const timeline = proj.timeline || [];
  timelineEl.innerHTML = timeline.map(m => {
    const netClass = m.net >= 0 ? 'pos' : 'neg';
    const accClass = m.cumulativeBalance >= 0 ? 'pos' : 'neg';
    return `<div class="timeline-month-row ${m.isCurrentMonth ? 'current' : ''}">
      <div class="timeline-month-top">
        <strong>${m.label}${m.isCurrentMonth ? ' · Atual' : ''}</strong>
        <span class="health-badge ${m.health?.status || 'neutral'}">${m.health?.label || '—'}</span>
      </div>
      <div class="timeline-month-values">
        <div>Receitas<b>${formatEuro(m.income)}</b></div>
        <div>Despesas<b>${formatEuro(m.expenses)}</b></div>
        <div>Saldo<b class="${netClass}">${m.net >= 0 ? '+' : ''}${formatEuro(m.net)}</b></div>
        <div>Acum.<b class="${accClass}">${formatEuro(m.cumulativeBalance)}</b></div>
      </div>
    </div>`;
  }).join('') || '<p class="empty-muted">Sem meses para projetar.</p>';
}

async function loadMobileData() {
  const auth = localStorage.getItem('auth_user');
  if (!auth) return;
  try {
    let [transactions, dash, budgets, projections] = await Promise.all([
      ApiService.getTransactions(),
      ApiService.getDashboard(selectedMobileYear, selectedMobileMonth),
      ApiService.getPlanning(selectedMobileYear, selectedMobileMonth),
      ApiService.getProjections(currentReportHorizon)
    ]);
    if (dash && (dash.error === 'Não autorizado.' || dash.status === 401)) {
      if (localStorage.getItem('auth_user')) {
        localStorage.removeItem('auth_user');
        document.body.classList.add('auth-lock');
        showMobileToast('Sessão expirada. Por favor inicie sessão novamente.');
      }
      return;
    }
    if (!Array.isArray(transactions)) transactions = [];
    if (!dash || dash.error) dash = { income: 0, expenses: 0, savings: 0, expensesByCategory: [], recurringIncome: 0, recurringExpenses: 0 };
    if (!Array.isArray(budgets)) budgets = [];
    currentMobileTransactions = transactions;
    currentMobileProjections = (projections && !projections.error) ? projections : null;

    const incSub = document.getElementById('home-income-sub');
    const expSub = document.getElementById('home-expenses-sub');
    if (incSub) {
      incSub.textContent = dash.recurringIncome > 0 ? `Fixo: ${formatEuro(dash.recurringIncome)}` : 'Sem fixas';
    }
    if (expSub) {
      expSub.textContent = dash.recurringExpenses > 0 ? `Fixo: ${formatEuro(dash.recurringExpenses)}` : 'Sem fixas';
    }
    updateHomePeriodLabel();
    updateManualProjectionPreview();
    updateModalProjectionPreview();
    renderMobileProjections(currentMobileProjections);

    // 1. Atualizar Saldo e Estatísticas do Início
    const balanceElem = document.getElementById('balance-value');
    if (balanceElem && balanceElem.dataset.hidden !== 'true') {
      balanceElem.textContent = `€ ${dash.savings.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    const incVal = document.getElementById('home-income-val');
    if (incVal) incVal.textContent = `€ ${dash.income.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}`;

    // Populate Report Accordions
    const repInc = document.getElementById('mob-rep-income');
    const repExp = document.getElementById('mob-rep-expenses');
    const repSav = document.getElementById('mob-rep-savings');
    if (repInc) repInc.textContent = `€ ${dash.income.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}`;
    if (repExp) repExp.textContent = `€ ${dash.expenses.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}`;
    if (repSav) repSav.textContent = `€ ${dash.savings.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}`;

    const rep6mInc = document.getElementById('mob-rep-6m-inc');
    const rep6mExp = document.getElementById('mob-rep-6m-exp');
    const rep6mBal = document.getElementById('mob-rep-6m-bal');

    if (rep6mInc && rep6mExp && rep6mBal) {
      const now = new Date();
      const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
      
      let inc6 = 0, exp6 = 0;
      transactions.forEach(t => {
        if (!t.occurredOn) return;
        const d = new Date(t.occurredOn);
        if (d >= sixMonthsAgo) {
          if (t.kind === 'income') inc6 += t.amount;
          if (t.kind === 'expense') exp6 += t.amount;
        }
      });
      
      rep6mInc.textContent = `€ ${inc6.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}`;
      rep6mExp.textContent = `€ ${exp6.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}`;
      rep6mBal.textContent = `€ ${(inc6 - exp6).toLocaleString('pt-PT', { minimumFractionDigits: 2 })}`;
    }

    const expVal = document.getElementById('home-expenses-val');
    if (expVal) expVal.textContent = `€ ${dash.expenses.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}`;

    // 2. Renderizar Lançamentos Recentes no Início
    const homeTxElem = document.getElementById('mobile-transactions');
    if (homeTxElem) {
      homeTxElem.innerHTML = currentMobileTransactions.slice(0, 4).map(mobileTransactionRowMarkup).join('') ||
        '<p style="color:#8a9993;font-size:11px;padding:12px 0;">Sem lançamentos recentes.</p>';
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    // 3. Renderizar Lançamentos com Filtro na Aba Movimentos
    renderFilteredTransactions();

    // 4. Renderizar Categorias no Início
    const catList = document.getElementById('home-categories-list');
    if (catList && dash.expensesByCategory) {
      const colors = ['food', 'home', 'move'];
      const icons = ['⌘', '⌂', '⌁'];
      const totalExp = dash.expenses || 1;
      catList.innerHTML = dash.expensesByCategory.map((cat, i) => {
        const pct = Math.round((cat.amount / totalExp) * 100);
        return `<article class="category-card ${colors[i % 3]}">
          <i>${icons[i % 3]}</i>
          <span>${cat.name}</span>
          <b>€ ${Number(cat.amount).toLocaleString('pt-PT', { minimumFractionDigits: 2 })}</b>
          <small>${pct}% do total</small>
        </article>`;
      }).join('');
    }

    // 5. Renderizar Orçamentos no Planeamento
    const budgetsElem = document.getElementById('mobile-budgets-container');
    if (budgetsElem && Array.isArray(budgets)) {
      budgetsElem.innerHTML = budgets.map(b => {
        const pct = Math.min(100, Math.round((b.spent / b.limit) * 100));
        return `<div>
          <div><span>${b.category}</span><b>€ ${b.spent.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} <small>/ € ${b.limit.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}</small></b></div>
          <i><em class="${pct > 85 ? 'amber' : ''}" style="width:${pct}%"></em></i>
        </div>`;
      }).join('');
    }

    await renderMobileSettings();
  } catch (err) {
    console.error('Erro ao carregar dados mobile:', err);
  }
}

async function renderMobileSettings() {
  const profileForm = document.getElementById('mobile-profile-form');
  if (!profileForm) return;
  try {
    const profile = await ApiService.getProfile();
    if (profile && !profile.error) {
      document.getElementById('mobile-profile-name').value = profile.name || '';
      document.getElementById('mobile-profile-email').value = profile.email || '';
      if (profile.savingsGoal) {
        document.getElementById('mobile-profile-savings').value = profile.savingsGoal;
      }
    }
  } catch (err) {
    console.error('Erro ao carregar perfil mobile:', err);
  }
}

function renderFilteredTransactions() {
  const allTxElem = document.getElementById('all-mobile-transactions');
  if (!allTxElem) return;

  let list = currentMobileTransactions;
  if (currentMobileFilter === 'income') list = list.filter(t => t.kind === 'income');
  if (currentMobileFilter === 'expense') list = list.filter(t => t.kind === 'expense');

  allTxElem.innerHTML = list.map(mobileTransactionRowMarkup).join('') ||
    '<p style="color:#8a9993;font-size:11px;padding:15px 0;text-align:center;">Nenhum lançamento encontrado nesta categoria.</p>';
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

// Navegação entre Vistas Mapeadas
function switchMobilePage(page) {
  document.querySelectorAll('.mobile-view').forEach(view => view.classList.remove('active'));
  const targetView = document.getElementById(`${page}-view`);
  if (targetView) targetView.classList.add('active');

  document.querySelectorAll('.bottom-nav button').forEach(nav => {
    nav.classList.toggle('active', nav.dataset.page === page);
  });
  if (page === 'add') {
    updateManualProjectionPreview();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.querySelectorAll('[data-page]').forEach(btn => {
  btn.addEventListener('click', () => {
    switchMobilePage(btn.dataset.page);
  });
});

// Filtros de Chips em Movimentos
document.querySelectorAll('.chip-filter').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.chip-filter').forEach(c => c.classList.remove('selected'));
    chip.classList.add('selected');
    currentMobileFilter = chip.dataset.filter;
    renderFilteredTransactions();
  });
});

window.toggleMobileMenu = function(e, btn) {
  const menu = btn.closest('.mobile-tx-actions').querySelector('.mobile-tx-menu');
  const isOpen = menu?.classList.contains('open');
  document.querySelectorAll('.mobile-tx-menu.open').forEach(m => {
    m.classList.remove('open');
    const row = m.closest('.mobile-transaction');
    if (row) {
      row.style.zIndex = '';
      row.classList.remove('has-menu-open');
    }
  });
  if (!isOpen && menu) {
    menu.classList.add('open');
    const row = menu.closest('.mobile-transaction');
    if (row) {
      row.style.zIndex = '999';
      row.classList.add('has-menu-open');
    }
  }
  e.stopPropagation();
};

document.addEventListener('click', (e) => {
  if (!e.target.closest('.mobile-tx-menu')) {
    document.querySelectorAll('.mobile-tx-menu.open').forEach(m => {
      m.classList.remove('open');
      const row = m.closest('.mobile-transaction');
      if (row) {
        row.style.zIndex = '';
        row.classList.remove('has-menu-open');
      }
    });
  }
});

// Modais: Abertura e Fechamento
const entryModal = document.getElementById('mobile-entry-modal');
const editModal = document.getElementById('mobile-edit-modal');
const viewModal = document.getElementById('mobile-view-modal');
const bankModal = document.getElementById('mobile-bank-modal');
const profileModal = document.getElementById('mobile-profile-modal');
const menuModal = document.getElementById('mobile-menu-modal');

document.getElementById('mobile-filter-btn')?.addEventListener('click', () => {
  entryModal?.classList.add('show');
  updateModalProjectionPreview();
});
document.getElementById('quick-add-manual-btn')?.addEventListener('click', () => {
  entryModal?.classList.add('show');
  updateModalProjectionPreview();
});
document.getElementById('tx-add-manual-btn')?.addEventListener('click', () => {
  entryModal?.classList.add('show');
  updateModalProjectionPreview();
});
document.getElementById('close-entry-modal')?.addEventListener('click', () => entryModal?.classList.remove('show'));

document.getElementById('close-edit-modal')?.addEventListener('click', () => editModal?.classList.remove('show'));
document.getElementById('close-view-modal')?.addEventListener('click', () => viewModal?.classList.remove('show'));

document.getElementById('open-bank-modal-btn')?.addEventListener('click', () => bankModal?.classList.add('show'));
document.getElementById('mobile-connect-another-bank')?.addEventListener('click', () => bankModal?.classList.add('show'));
document.getElementById('close-bank-modal')?.addEventListener('click', () => bankModal?.classList.remove('show'));

document.getElementById('open-profile-btn')?.addEventListener('click', () => profileModal?.classList.add('show'));
document.getElementById('close-profile-modal')?.addEventListener('click', () => profileModal?.classList.remove('show'));

document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
  menuModal?.classList.add('show');
  if (typeof lucide !== 'undefined') lucide.createIcons();
});
document.getElementById('close-menu-modal')?.addEventListener('click', () => menuModal?.classList.remove('show'));

document.getElementById('menu-btn-profile')?.addEventListener('click', () => {
  menuModal?.classList.remove('show');
  profileModal?.classList.add('show');
});

document.addEventListener('click', async (e) => {
  const logoutBtn = e.target.closest('#menu-btn-logout');
  if (logoutBtn) {
    menuModal?.classList.remove('show');
    if (window.CustomDialog && typeof window.CustomDialog.confirm === 'function') {
      if (await window.CustomDialog.confirm('Tem a certeza que deseja sair da sua conta?')) {
        localStorage.removeItem('auth_user');
        window.location.reload();
      }
    } else {
      if (confirm('Tem a certeza que deseja sair da sua conta?')) {
        localStorage.removeItem('auth_user');
        window.location.reload();
      }
    }
  }
});

[entryModal, editModal, viewModal, bankModal, profileModal, menuModal].forEach(m => {
  m?.addEventListener('click', (e) => {
    if (e.target === m) m.classList.remove('show');
  });
});

// Submissão do Formulário de Criação Manual (Modal ou Aba)
async function handleCreateSubmit(e, form) {
  e.preventDefault();
  const desc = form.querySelector('[name="description"]')?.value || form.querySelector('#manual-desc')?.value;
  const amount = parseFloat(form.querySelector('[name="amount"]')?.value || form.querySelector('#manual-amount')?.value);
  const kind = form.querySelector('[name="type"]')?.value || form.querySelector('#manual-kind')?.value || 'expense';
  const category = form.querySelector('[name="category"]')?.value || form.querySelector('#manual-cat')?.value || 'Outros';
  const isRecurring = Boolean(form.querySelector('[name="isRecurring"]')?.checked || form.querySelector('#manual-recurring')?.checked);

  if (!desc || isNaN(amount) || amount <= 0) return;

  try {
    await ApiService.createTransaction({
      description: desc.trim(),
      amount,
      kind,
      category,
      isRecurring,
      recurrence: isRecurring ? 'monthly' : null,
      source: 'Mobile',
      occurredOn: new Date().toISOString()
    });
    await loadMobileData();
    entryModal?.classList.remove('show');
    form.reset();
    updateManualProjectionPreview();
    updateModalProjectionPreview();
    showMobileToast(isRecurring ? 'Lançamento recorrente guardado (todos os meses).' : 'Lançamento guardado com sucesso.');
    switchMobilePage('transactions');
  } catch (err) {
    showMobileToast('Erro ao guardar lançamento.');
  }
}

document.getElementById('mobile-entry-form')?.addEventListener('submit', (e) => handleCreateSubmit(e, e.target));
document.getElementById('mobile-direct-form')?.addEventListener('submit', (e) => handleCreateSubmit(e, e.target));

// Ver Detalhes do Lançamento
window.openMobileViewModal = function(id) {
  const t = currentMobileTransactions.find(tx => tx.id === id);
  if (!t) return;
  
  document.querySelectorAll('.mobile-tx-menu.open').forEach(m => {
    m.classList.remove('open');
    const row = m.closest('.mobile-transaction');
    if (row) {
      row.style.zIndex = '';
      row.classList.remove('has-menu-open');
    }
  });

  
  document.getElementById('mobile-view-desc').textContent = t.description;
  document.getElementById('mobile-view-amount').textContent = formatMobileAmount(t.amount, t.kind);
  document.getElementById('mobile-view-amount').style.color = t.kind === 'income' ? '#278260' : '#d87657';
  
  document.getElementById('mobile-view-kind').textContent = t.kind === 'income' ? 'Receita' : 'Despesa';
  document.getElementById('mobile-view-kind').style.color = t.kind === 'income' ? '#278260' : '#d87657';
  document.getElementById('mobile-view-kind').style.background = t.kind === 'income' ? '#e4f2e8' : '#fbede5';
  
  document.getElementById('mobile-view-date').textContent = formatMobileDate(t.occurredOn, t.source);
  document.getElementById('mobile-view-cat').textContent = t.category || 'Outros';
  document.getElementById('mobile-view-source').textContent = t.source || 'Manual';
  document.getElementById('mobile-view-status').textContent = (t.isRecurring || t.status === 'Recurring') ? 'Recorrente · Mensal' : (t.status || 'Confirmado');
  
  const fileContainer = document.getElementById('mobile-view-file-container');
  const img = document.getElementById('mobile-view-image');
  const pdf = document.getElementById('mobile-view-pdf');
  
  if (t.receipt_url) {
    fileContainer.style.display = 'block';
    if (t.receipt_url.toLowerCase().endsWith('.pdf') || t.receipt_url.startsWith('data:application/pdf')) {
      img.style.display = 'none';
      pdf.style.display = 'flex';
      pdf.href = t.receipt_url;
    } else {
      pdf.style.display = 'none';
      img.style.display = 'block';
      img.src = t.receipt_url;
    }
  } else {
    fileContainer.style.display = 'none';
  }
  
  viewModal?.classList.add('show');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

// Edição de Lançamento
window.openMobileEditModal = function(id) {
  const t = currentMobileTransactions.find(tx => tx.id === id);
  if (!t) return;
  
  document.querySelectorAll('.mobile-tx-menu.open').forEach(m => {
    m.classList.remove('open');
    const row = m.closest('.mobile-transaction');
    if (row) {
      row.style.zIndex = '';
      row.classList.remove('has-menu-open');
    }
  });
  document.getElementById('mobile-edit-id').value = t.id;
  document.getElementById('mobile-edit-desc').value = t.description;
  document.getElementById('mobile-edit-amount').value = t.amount;
  document.getElementById('mobile-edit-kind').value = t.kind;
  document.getElementById('mobile-edit-cat').value = t.category || 'Outros';
  const editRec = document.getElementById('mobile-edit-recurring');
  if (editRec) editRec.checked = Boolean(t.isRecurring || t.status === 'Recurring');
  editModal?.classList.add('show');
}

document.getElementById('mobile-edit-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('mobile-edit-id').value;
  const isRecurring = Boolean(document.getElementById('mobile-edit-recurring')?.checked);
  const updates = {
    description: document.getElementById('mobile-edit-desc').value,
    amount: parseFloat(document.getElementById('mobile-edit-amount').value),
    kind: document.getElementById('mobile-edit-kind').value,
    category: document.getElementById('mobile-edit-cat').value,
    isRecurring,
    recurrence: isRecurring ? 'monthly' : null
  };
  try {
    await ApiService.updateTransaction(id, updates);
    await loadMobileData();
    editModal?.classList.remove('show');
    showMobileToast('Lançamento atualizado.');
  } catch (err) {
    showMobileToast('Erro ao atualizar lançamento.');
  }
});

// Eliminar Lançamento
window.deleteMobileTransaction = async function(id) {
  document.querySelectorAll('.mobile-tx-menu.open').forEach(m => {
    m.classList.remove('open');
    const row = m.closest('.mobile-transaction');
    if (row) {
      row.style.zIndex = '';
      row.classList.remove('has-menu-open');
    }
  });

  if (!(await window.CustomDialog.confirm('Tem a certeza que quer excluir este lançamento?'))) return;
  try {
    await ApiService.deleteTransaction(id);
    await loadMobileData();
    showMobileToast('Lançamento excluído.');
  } catch (err) {
    showMobileToast('Erro ao excluir lançamento.');
  }
}

// Conexão Open Banking no Mobile
document.getElementById('mobile-confirm-bank')?.addEventListener('click', async () => {
  const bankSelect = document.getElementById('mobile-bank-select');
  const institutionName = bankSelect ? bankSelect.value : 'Banco Autorizado';
  try {
    showMobileToast(`Autenticando no ${institutionName}...`);
    await ApiService.createBankConnection({ provider: 'SIBS_OpenBanking', institutionName });
    await loadMobileData();
    bankModal?.classList.remove('show');
    showMobileToast(`Conta do ${institutionName} ligada com sucesso!`);
  } catch (err) {
    showMobileToast('Erro ao ligar conta bancária.');
  }
});

// Ocultar / Mostrar Saldo
document.getElementById('hide-balance')?.addEventListener('click', function () {
  const balance = document.getElementById('balance-value');
  if (!balance) return;
  const hidden = balance.dataset.hidden === 'true';
  
  if (!hidden) {
    balance.dataset.hidden = 'true';
    balance.textContent = '€ ••••••••';
    this.innerHTML = '<i data-lucide="eye" style="width:16px; height:16px;"></i>';
  } else {
    balance.dataset.hidden = 'false';
    loadMobileData();
    this.innerHTML = '<i data-lucide="eye-off" style="width:16px; height:16px;"></i>';
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
});

// (Tab logic removed since the new design is unified)

// Upload de Comprovativo OCR
const mobileFileInput = document.getElementById('mobile-file');
document.getElementById('mobile-upload-zone')?.addEventListener('click', () => mobileFileInput?.click());

mobileFileInput?.addEventListener('change', async () => {
  if (mobileFileInput.files[0]) {
    const file = mobileFileInput.files[0];
    const uploadText = document.getElementById('mobile-upload-text');
    const originalText = uploadText ? uploadText.innerHTML : '';
    
    if (uploadText) {
      uploadText.innerHTML = `<span style="color:#00713d; font-weight:600;">A IA está a analisar o documento...</span>`;
    }
    
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = async () => {
      const base64Str = reader.result;
      try {
        const res = await ApiService.parseAi({
          fileBase64: base64Str,
          mimeType: file.type || 'application/pdf'
        });
        
        if (uploadText) {
          uploadText.innerHTML = `<span style="color:#00713d; font-weight:600;">✓ Fatura lida com sucesso!</span>`;
          setTimeout(() => uploadText.innerHTML = originalText, 3500);
        }
        
        const manualDesc = document.getElementById('manual-desc');
        const manualAmount = document.getElementById('manual-amount');
        const manualKind = document.getElementById('manual-kind');
        const manualCat = document.getElementById('manual-cat');
        
        if (manualDesc) manualDesc.value = res.description || '';
        if (manualAmount && res.amount) manualAmount.value = parseFloat(res.amount).toFixed(2);
        if (manualKind && res.kind) manualKind.value = res.kind;
        if (manualCat && res.category) manualCat.value = res.category;
        updateManualProjectionPreview();
        
      } catch (err) {
        if (uploadText) {
          uploadText.innerHTML = `<span style="color:#d93025; font-weight:600;">Erro ao analisar. Tente novamente.</span>`;
          setTimeout(() => uploadText.innerHTML = originalText, 3500);
        }
      }
    };
    
    mobileFileInput.value = '';
  }
});

// Redirecionamento para a Versão Desktop
document.getElementById('switch-desktop-btn')?.addEventListener('click', () => {
  window.location.href = '/index.html?mode=desktop';
});

function showMobileToast(message) {
  let type = "info";
  let title = "Informação";
  const msgLower = message.toLowerCase();
  
  if (msgLower.includes('erro') || msgLower.includes('expirada') || msgLower.includes('falha')) {
    type = "error"; title = "Erro";
  } else if (msgLower.includes('sucesso') || msgLower.includes('atualizado') || msgLower.includes('excluído') || msgLower.includes('guardado')) {
    type = "success"; title = "Sucesso";
  }
  
  if (window.CustomDialog && window.CustomDialog.toast) {
    window.CustomDialog.toast(message, title, type);
  } else {
    // fallback
    const toast = document.getElementById('mobile-toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3500);
  }
}

function renderMobileCurrentDate() {
  const dateElem = document.getElementById('mobile-current-date');
  if (!dateElem) return;
  const d = new Date();
  dateElem.textContent = d.toLocaleDateString('pt-PT', { weekday: 'short', day: '2-digit', month: 'short' }).toUpperCase();
}

// Limpar utilizadores locais legados
localStorage.removeItem('finance_app_users');

// Gestão de Sessão & Login/Registo Mobile
let mobileIsRegisterMode = false;
const mobileAuthToggle = document.getElementById('mobile-auth-toggle');
const mobileAuthLabel = document.getElementById('mobile-auth-label');
const mobileAuthTitle = document.getElementById('mobile-auth-title');
const mobileAuthSubmit = document.getElementById('mobile-auth-submit');
const mobileNameLabel = document.getElementById('mobile-auth-name-label');
const mobileNameInput = document.getElementById('mobile-login-name');

if (mobileAuthToggle) {
  mobileAuthToggle.addEventListener('click', (e) => {
    e.preventDefault();
    mobileIsRegisterMode = !mobileIsRegisterMode;
    const mobileAuthLabel = document.querySelector('.auth-box p') || document.getElementById('mobile-auth-label');
    if (mobileIsRegisterMode) {
      if (mobileAuthLabel) mobileAuthLabel.textContent = 'REGISTO';
      mobileAuthTitle.textContent = 'Criar uma conta';
      mobileAuthSubmit.textContent = 'Registar e Entrar';
      mobileAuthToggle.textContent = 'Já tem conta? Entrar';
      mobileNameLabel.style.display = 'grid';
      mobileNameInput.required = true;
    } else {
      if (mobileAuthLabel) mobileAuthLabel.textContent = 'ACESSO';
      mobileAuthTitle.textContent = 'Finance App';
      mobileAuthSubmit.textContent = 'Entrar';
      mobileAuthToggle.textContent = 'Ainda não tem conta? Criar conta';
      mobileNameLabel.style.display = 'none';
      mobileNameInput.required = false;
    }
  });
}

const mobileLoginForm = document.getElementById('mobile-login-form');
if (mobileLoginForm) {
  mobileLoginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('mobile-login-email').value;
    const pass = document.getElementById('mobile-login-pass').value;
    const originalText = mobileAuthSubmit.textContent;
    mobileAuthSubmit.textContent = 'Aguarde...';
    mobileAuthSubmit.disabled = true;
    
    try {
      if (mobileIsRegisterMode) {
        const name = mobileNameInput.value;
        if (!name) {
          mobileAuthSubmit.textContent = originalText;
          mobileAuthSubmit.disabled = false;
          await window.CustomDialog.alert('Por favor, introduza o seu nome.');
          return;
        }
        
        const res = await fetch('/api/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, email, pass })
        });
        
        const data = await res.json();
        if (res.ok) {
          mobileLoginSuccess(data.user, data.token);
        } else {
          await window.CustomDialog.alert(data.error || 'Erro ao criar conta.');
        }
        
      } else {
        const res = await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, pass })
        });
        
        const data = await res.json();
        if (res.ok) {
          mobileLoginSuccess(data.user, data.token);
        } else {
          await window.CustomDialog.alert(data.error || 'Email ou senha incorretos.');
        }
      }
    } catch (err) {
      await window.CustomDialog.alert('Erro de comunicação com o servidor.');
    } finally {
      mobileAuthSubmit.textContent = originalText;
      mobileAuthSubmit.disabled = false;
    }
  });
}

function mobileLoginSuccess(user, token) {
  document.body.classList.remove('auth-lock');
  localStorage.setItem('auth_user', JSON.stringify({ name: user.name, token, id: user.id }));
  
  const profileName = document.querySelector('.profile-header-modal h3');
  if (profileName) profileName.textContent = user.name;
  
  const homeTitle = document.querySelector('.mobile-header h1');
  if (homeTitle) homeTitle.innerHTML = `Olá, ${user.name.split(' ')[0]}`;
  
  document.querySelectorAll('.profile-photo').forEach(el => {
    el.textContent = user.name.charAt(0).toUpperCase();
  });
  
  showMobileToast(`Sessão iniciada como ${user.name}.`);
  loadMobileData();
}

const savedAuthUserStr = localStorage.getItem('auth_user');
if (savedAuthUserStr) {
  try {
    const savedAuthUser = JSON.parse(savedAuthUserStr);
    document.body.classList.remove('auth-lock');
    const profileName = document.querySelector('.profile-header-modal h3');
    if (profileName) profileName.textContent = savedAuthUser.name;
    const homeTitle = document.querySelector('.mobile-header h1');
    if (homeTitle) homeTitle.innerHTML = `Olá, ${savedAuthUser.name.split(' ')[0]}`;
    document.querySelectorAll('.profile-photo').forEach(el => {
      el.textContent = savedAuthUser.name.charAt(0).toUpperCase();
    });
  } catch (e) {
    localStorage.removeItem('auth_user');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  renderMobileCurrentDate();
  populateMobileMonthSelector();
  loadMobileData();

  document.getElementById('mobile-month-selector')?.addEventListener('change', (e) => {
    const [y, m] = e.target.value.split('-');
    selectedMobileYear = parseInt(y, 10);
    selectedMobileMonth = parseInt(m, 10);
    loadMobileData();
  });

  ['manual-amount', 'manual-kind', 'manual-recurring'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', updateManualProjectionPreview);
    document.getElementById(id)?.addEventListener('change', updateManualProjectionPreview);
  });

  document.querySelectorAll('#manual-horizon-pills button').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#manual-horizon-pills button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentManualHorizon = parseInt(btn.dataset.months, 10) || 6;
      updateManualProjectionPreview();
    });
  });

  document.querySelectorAll('#mobile-proj-horizon button').forEach(btn => {
    btn.addEventListener('click', async () => {
      document.querySelectorAll('#mobile-proj-horizon button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentReportHorizon = parseInt(btn.dataset.months, 10) || 6;
      try {
        const projections = await ApiService.getProjections(currentReportHorizon);
        if (projections && !projections.error) {
          currentMobileProjections = projections;
          renderMobileProjections(currentMobileProjections);
        }
      } catch (e) {}
    });
  });

  const mobileEntryForm = document.getElementById('mobile-entry-form');
  if (mobileEntryForm) {
    mobileEntryForm.addEventListener('input', updateModalProjectionPreview);
    mobileEntryForm.addEventListener('change', updateModalProjectionPreview);
  }

  // Report Cards Accordion Logic
  document.querySelectorAll('.mobile-report-cards article').forEach(card => {
    const header = card.querySelector('.card-header');
    if (header) {
      header.addEventListener('click', () => {
        card.classList.toggle('expanded');
      });
    }
  });

  // Logout Mobile
  const mobileLogoutBtn = document.getElementById('mobile-logout-btn');
  if (mobileLogoutBtn) {
    mobileLogoutBtn.addEventListener('click', async () => {
      if (await window.CustomDialog.confirm('Tem a certeza que deseja terminar a sessão?')) {
        localStorage.removeItem('auth_user');
        window.location.reload();
      }
    });
  }

  const mobileProfileForm = document.getElementById('mobile-profile-form');
  if (mobileProfileForm) {
    mobileProfileForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = document.getElementById('mobile-profile-msg');
      const name = document.getElementById('mobile-profile-name').value;
      const savingsGoal = document.getElementById('mobile-profile-savings').value;
      const password = document.getElementById('mobile-profile-password').value;

      try {
        msg.textContent = 'A guardar...';
        msg.style.color = '#197a57';
        
        const payload = { name };
        if (savingsGoal !== '') {
          payload.savingsGoal = parseFloat(savingsGoal);
        }
        if (password) {
          payload.password = password;
        }

        const res = await ApiService.updateProfile(payload);
        if (res.error) {
          msg.textContent = res.error;
          msg.style.color = 'red';
        } else {
          msg.textContent = 'Perfil atualizado com sucesso!';
          document.getElementById('mobile-profile-password').value = '';
          const authUser = JSON.parse(localStorage.getItem('auth_user') || '{}');
          if (res.user) {
            authUser.name = res.user.name;
            localStorage.setItem('auth_user', JSON.stringify(authUser));
            document.querySelectorAll('.profile-photo').forEach(el => {
              el.textContent = authUser.name.charAt(0).toUpperCase();
            });
            const profileName = document.querySelector('.profile-header-modal h3');
            if (profileName) profileName.textContent = authUser.name;
            const homeTitle = document.querySelector('.mobile-header h1');
            if (homeTitle) homeTitle.innerHTML = `Olá, ${authUser.name.split(' ')[0]} <span>✦</span>`;
          }
          setTimeout(() => msg.textContent = '', 3000);
        }
      } catch (err) {
        msg.textContent = 'Erro ao atualizar perfil.';
        msg.style.color = 'red';
      }
    });
  }

  // Inicializar Lucide Icons
  if (typeof lucide !== 'undefined') {
    lucide.createIcons();
  }
});
loadMobileData();
