(() => {
  'use strict';

  const DEFAULT_ORDER_NUMBER = '853933';

  const PROCESSING_STAGES = [
    { code: 'received', label: 'Заявка получена' },
    { code: 'matching', label: 'Подбираем товары' },
    { code: 'offer_ready', label: 'Предложение готово' },
    { code: 'fulfillment', label: 'Сборка и отгрузка' },
    { code: 'completed', label: 'Заявка выполнена' },
  ];

  const PROCESSING_META = {
    received: { label: 'Заявка получена', badge: 'text-bg-secondary' },
    matching: { label: 'Идёт подбор товаров', badge: 'text-bg-primary' },
    offer_ready: { label: 'Предложение готово', badge: 'text-bg-success' },
    fulfillment: { label: 'Сборка и отгрузка', badge: 'text-bg-info' },
    completed: { label: 'Заявка выполнена', badge: 'text-bg-success' },
  };

  const PAYMENT_META = {
    not_issued: { label: 'Счёт не выставлен', badge: 'text-bg-secondary' },
    unpaid: { label: 'Не оплачено', badge: 'text-bg-warning' },
    paid: { label: 'Оплачено', badge: 'text-bg-success' },
  };

  const EVENT_KIND_LABELS = {
    processing: 'Обработка',
    payment: 'Оплата',
    system: 'Информация',
  };

  const ICONS = {
    check: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M12.736 3.97a.733.733 0 0 1 1.047 0c.286.289.29.756.01 1.05L7.88 12.01a.733.733 0 0 1-1.065.02L3.217 8.384a.757.757 0 0 1 0-1.06.733.733 0 0 1 1.047 0l3.052 3.093 5.4-6.425z"/></svg>',
    download: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M.5 9.9a.5.5 0 0 1 .5.5v2.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2.5a.5.5 0 0 1 1 0v2.5a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2v-2.5a.5.5 0 0 1 .5-.5z"/><path d="M7.646 11.854a.5.5 0 0 0 .708 0l3-3a.5.5 0 0 0-.708-.708L8.5 10.293V1.5a.5.5 0 0 0-1 0v8.793L5.354 8.146a.5.5 0 1 0-.708.708l3 3z"/></svg>',
    truck: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" class="flex-shrink-0 mt-1" aria-hidden="true"><path d="M0 3.5A1.5 1.5 0 0 1 1.5 2h9A1.5 1.5 0 0 1 12 3.5V5h1.02a1.5 1.5 0 0 1 1.17.563l1.481 1.85a1.5 1.5 0 0 1 .329.938V10.5a1.5 1.5 0 0 1-1.5 1.5H14a2 2 0 1 1-4 0H5a2 2 0 1 1-3.998-.085A1.5 1.5 0 0 1 0 10.5v-7zm1.294 7.456A1.999 1.999 0 0 1 4.732 11h5.536a2.01 2.01 0 0 1 .732-.732V3.5a.5.5 0 0 0-.5-.5h-9a.5.5 0 0 0-.5.5v7a.5.5 0 0 0 .294.456zM12 10a2 2 0 0 1 1.732 1h.768a.5.5 0 0 0 .5-.5V8.35a.5.5 0 0 0-.11-.312l-1.48-1.85A.5.5 0 0 0 13.02 6H12v4zm-9 1a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm9 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/></svg>',
    card: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M0 4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V4zm2-1a1 1 0 0 0-1 1v1h14V4a1 1 0 0 0-1-1H2zm13 4H1v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V7z"/><path d="M2 10a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v1a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-1z"/></svg>',
  };

  const state = {
    order: null,
    scenarios: [],
    filter: 'all',
    busy: false,
    orderNumber: DEFAULT_ORDER_NUMBER,
  };

  const $ = (id) => document.getElementById(id);

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => {
      switch (char) {
        case '&': return '&amp;';
        case '<': return '&lt;';
        case '>': return '&gt;';
        case '"': return '&quot;';
        case "'": return '&#39;';
        default: return char;
      }
    });
  }

  function plural(count, forms) {
    const n10 = count % 10;
    const n100 = count % 100;
    if (n10 === 1 && n100 !== 11) return forms[0];
    if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return forms[1];
    return forms[2];
  }

  function formatMoney(kopecks) {
    if (kopecks === null || kopecks === undefined) return '—';
    const hasKopecks = kopecks % 100 !== 0;
    return new Intl.NumberFormat('ru-RU', {
      style: 'currency',
      currency: 'RUB',
      minimumFractionDigits: hasKopecks ? 2 : 0,
      maximumFractionDigits: hasKopecks ? 2 : 0,
    }).format(kopecks / 100);
  }

  function formatDateTime(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const datePart = new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
    const timePart = new Intl.DateTimeFormat('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
    return `${datePart}, ${timePart}`;
  }

  function announce(message) {
    const region = $('live-region');
    region.textContent = '';
    window.setTimeout(() => {
      region.textContent = message;
    }, 50);
  }

  function getStatusCopy(order) {
    switch (order.processingStatus) {
      case 'received':
        return {
          title: 'Заявка зарегистрирована',
          description: 'Мы получили заявку и поставили её в очередь на обработку. Скоро менеджер проверит состав и начнёт подбор товаров у поставщиков.',
          next: 'Подбор товаров у поставщиков, фиксация цен и сроков отгрузки.',
          actionRequired: false,
          action: 'Действий от вас пока не требуется.',
        };
      case 'matching': {
        const pendingPart = order.pendingCount > 0
          ? ` Осталось подобрать: ${order.pendingCount} ${plural(order.pendingCount, ['позиция', 'позиции', 'позиций'])}.`
          : '';
        return {
          title: 'Идёт подбор товаров',
          description: `Подобрано ${order.matchedCount} из ${order.totalCount} позиций: по ним уже есть цены и сроки отгрузки.${pendingPart}`,
          next: order.pendingCount > 0
            ? 'Подбор оставшихся позиций и формирование окончательного предложения.'
            : 'Формирование окончательного предложения.',
          actionRequired: false,
          action: 'Оплата пока не требуется. Вы можете проверить подобранные позиции и скачать предварительный счёт.',
        };
      }
      case 'offer_ready':
        return {
          title: 'Предложение готово',
          description: `Все ${order.totalCount} ${plural(order.totalCount, ['позиция', 'позиции', 'позиций'])} подобраны, цены и сроки зафиксированы. Итоговая сумма — ${formatMoney(order.totalKopecks)}.`,
          next: 'После оплаты мы начнём сборку и передадим заказ в доставку.',
          actionRequired: true,
          action: 'Проверьте предложение и оплатите счёт.',
        };
      case 'fulfillment':
        return {
          title: 'Оплата получена, заказ готовится к отгрузке',
          description: 'Мы собираем товары и передаём заказ в доставку. Сроки отгрузки по каждой позиции указаны в составе заявки.',
          next: 'Отгрузка позиций в указанные сроки.',
          actionRequired: false,
          action: 'Действий от вас не требуется.',
        };
      case 'completed':
        return {
          title: 'Заявка выполнена',
          description: 'Все позиции отгружены, заявка закрыта.',
          next: 'Заявка завершена — дополнительных шагов нет.',
          actionRequired: false,
          action: 'Действий от вас не требуется.',
        };
      default:
        return {
          title: 'Статус уточняется',
          description: 'Информация о статусе заявки обновляется.',
          next: 'Уточнение статуса у менеджера.',
          actionRequired: false,
          action: 'Действий от вас не требуется.',
        };
    }
  }

  function renderHeader(order) {
    const processing = PROCESSING_META[order.processingStatus] ?? PROCESSING_META.received;
    const payment = PAYMENT_META[order.paymentStatus] ?? PAYMENT_META.not_issued;

    $('order-number').textContent = order.number;
    $('processing-badge').className = `badge rounded-pill ${processing.badge}`;
    $('processing-badge').textContent = processing.label;
    $('payment-badge').className = `badge rounded-pill ${payment.badge}`;
    $('payment-badge').textContent = payment.label;
    $('updated-at').textContent = order.updatedAt ? `Обновлено ${formatDateTime(order.updatedAt)}` : '';
    $('matched-count').textContent = order.matchedCount;
    $('total-count').textContent = order.totalCount;
    $('header-pending-note').textContent = order.pendingCount > 0
      ? `${order.pendingCount} ${plural(order.pendingCount, ['позиция ждёт', 'позиции ждут', 'позиций ждут'])} подбора`
      : 'Все позиции подобраны';
  }

  function renderStepper(order) {
    const currentIndex = Math.max(
      0,
      PROCESSING_STAGES.findIndex((stage) => stage.code === order.processingStatus),
    );
    $('stepper').innerHTML = PROCESSING_STAGES.map((stage, index) => {
      const isDone = index < currentIndex;
      const isCurrent = index === currentIndex;
      const stateLabel = isDone ? 'Пройдено' : isCurrent ? 'Сейчас' : 'Впереди';
      return `
        <div class="col">
          <div class="stage-card${isDone ? ' is-done' : ''}${isCurrent ? ' is-current' : ''}"${isCurrent ? ' aria-current="step"' : ''}>
            <span class="stage-dot" aria-hidden="true">${isDone ? ICONS.check : index + 1}</span>
            <span>
              <span class="d-block small fw-semibold lh-sm">${esc(stage.label)}</span>
              <span class="d-block small text-secondary mt-1">${stateLabel}</span>
            </span>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderCurrentStatus(order) {
    const copy = getStatusCopy(order);
    $('current-status').innerHTML = `
      <div class="small text-uppercase fw-semibold text-secondary mb-1">Сейчас происходит</div>
      <h3 class="h6 mb-2">${esc(copy.title)}</h3>
      <p class="mb-3">${esc(copy.description)}</p>
      <div class="row g-3">
        <div class="col-sm-6">
          <div class="small text-secondary mb-1">Что дальше</div>
          <div class="small">${esc(copy.next)}</div>
        </div>
        <div class="col-sm-6">
          <div class="small text-secondary mb-1">Ваше действие</div>
          <div class="d-flex align-items-start gap-2">
            <span class="badge ${copy.actionRequired ? 'text-bg-warning' : 'text-bg-light border'} flex-shrink-0">${copy.actionRequired ? 'Нужно' : 'Не требуется'}</span>
            <span class="small">${esc(copy.action)}</span>
          </div>
        </div>
      </div>
    `;
  }

  function renderPaymentPanel(order) {
    const meta = PAYMENT_META[order.paymentStatus] ?? PAYMENT_META.not_issued;
    let text;
    if (order.paymentStatus === 'not_issued') {
      text = 'Счёт ещё не сформирован. Он появится после начала подбора товаров; сейчас оплата не требуется.';
    } else if (order.paymentStatus === 'unpaid') {
      if (order.processingStatus === 'matching') {
        text = `Счёт №${order.invoice.number} сформирован на подобранные позиции и доступен для скачивания. Окончательная сумма будет уточнена после завершения подбора.`;
      } else {
        text = `Счёт №${order.invoice.number} сформирован и ожидает оплаты. После оплаты заказ перейдёт к сборке и отгрузке.`;
      }
    } else {
      const paidEvent = order.events.find((event) => event.kind === 'payment' && event.status === 'paid');
      text = `Оплата по счёту №${order.invoice.number} получена${paidEvent ? ` ${formatDateTime(paidEvent.createdAt)}` : ''}. Статус оплаты учитывается отдельно от этапов обработки заявки.`;
    }

    const panelClass = order.paymentStatus === 'unpaid'
      ? 'bg-warning-subtle bg-opacity-25 border-warning-subtle'
      : order.paymentStatus === 'paid'
        ? 'bg-success-subtle bg-opacity-25 border-success-subtle'
        : 'bg-body-tertiary';

    const panel = $('payment-panel');
    panel.className = `border rounded-3 p-3 h-100 ${panelClass}`;
    panel.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <div class="d-flex align-items-center gap-2">
          <span class="text-secondary" aria-hidden="true">${ICONS.card}</span>
          <span class="fw-semibold">Оплата</span>
        </div>
        <span class="badge ${meta.badge}">${esc(meta.label)}</span>
      </div>
      <p class="small mb-0">${esc(text)}</p>
    `;
  }

  function renderFilters(order) {
    const filters = [
      { key: 'all', label: `Все (${order.totalCount})` },
      { key: 'matched', label: `Подобранные (${order.matchedCount})` },
    ];
    if (order.pendingCount > 0) {
      filters.push({ key: 'pending', label: `Ожидают подбора (${order.pendingCount})` });
    }
    if (!filters.some((filter) => filter.key === state.filter)) state.filter = 'all';

    $('item-filters').innerHTML = filters.map((filter) => {
      const active = state.filter === filter.key;
      return `<button type="button" class="btn ${active ? 'btn-secondary' : 'btn-outline-secondary'}" data-filter="${filter.key}" aria-pressed="${active}">${esc(filter.label)}</button>`;
    }).join('');
  }

  function renderItem(item) {
    if (item.status === 'pending') {
      return `
        <article class="list-group-item p-3 p-md-4 item-pending bg-warning-subtle bg-opacity-10" id="item-${item.position}" data-status="pending">
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <span class="badge text-bg-light border">Позиция №${item.position}</span>
            <span class="badge text-bg-warning">Ожидает подбора</span>
          </div>
          <div class="row g-3">
            <div class="col-lg-7">
              <div class="small text-uppercase text-secondary fw-semibold mb-1">Ваша позиция</div>
              <div class="fw-semibold text-break-anywhere">${esc(item.clientName)}</div>
              <div class="mt-2 ps-3 py-2 pe-2 rounded-2 border border-warning-subtle bg-warning-subtle bg-opacity-25">
                <div class="small fw-semibold text-warning-emphasis mb-1">Предложение поставщика ещё не готово</div>
                <div class="small text-secondary">Менеджер подбирает товар у поставщика. Цена, сумма и срок отгрузки появятся после подбора.</div>
              </div>
            </div>
            <div class="col-lg-5">
              <div class="row g-2">
                <div class="col-4">
                  <div class="small text-secondary">Кол-во</div>
                  <div class="fw-semibold">${item.quantity} ${esc(item.unit)}</div>
                </div>
                <div class="col-4">
                  <div class="small text-secondary">Цена за ед.</div>
                  <div class="fw-semibold text-secondary">—</div>
                </div>
                <div class="col-4">
                  <div class="small text-secondary">Сумма</div>
                  <div class="fw-semibold text-secondary">—</div>
                </div>
              </div>
              <div class="small text-warning-emphasis mt-3">Позиция не включена в итог, пока не подобрана.</div>
              <div class="d-flex align-items-start gap-2 small text-secondary mt-2">${ICONS.truck}<span>Отгрузка: срок определится после подбора</span></div>
            </div>
          </div>
        </article>
      `;
    }

    return `
      <article class="list-group-item p-3 p-md-4" id="item-${item.position}" data-status="matched">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <span class="badge text-bg-light border">Позиция №${item.position}</span>
          <span class="badge text-bg-success-subtle text-success-emphasis border border-success-subtle">Подобран</span>
        </div>
        <div class="row g-3">
          <div class="col-lg-7">
            <div class="small text-uppercase text-secondary fw-semibold mb-1">Ваша позиция</div>
            <div class="fw-semibold text-break-anywhere">${esc(item.clientName)}</div>
            <div class="supplier-offer mt-2 ps-3 py-2 pe-2 bg-body-tertiary rounded-2">
              <div class="small text-uppercase text-secondary fw-semibold mb-1">Предложение поставщика</div>
              <div class="fw-medium text-break-anywhere">${esc(item.supplierName)}</div>
              <div class="small text-secondary mt-1">
                Арт. ${esc(item.supplierSku)}${item.isDemoOffer ? ' <span class="badge text-bg-warning-subtle text-warning-emphasis border border-warning-subtle ms-1">Демо-цена</span>' : ''}
              </div>
            </div>
          </div>
          <div class="col-lg-5">
            <div class="row g-2">
              <div class="col-4">
                <div class="small text-secondary">Кол-во</div>
                <div class="fw-semibold">${item.quantity} ${esc(item.unit)}</div>
              </div>
              <div class="col-4">
                <div class="small text-secondary">Цена за ед.</div>
                <div class="fw-semibold">${formatMoney(item.unitPriceKopecks)}</div>
              </div>
              <div class="col-4">
                <div class="small text-secondary">Сумма</div>
                <div class="fw-bold">${formatMoney(item.lineTotalKopecks)}</div>
              </div>
            </div>
            <div class="d-flex align-items-start gap-2 small text-secondary mt-3">${ICONS.truck}<span>Отгрузка: ${esc(item.shippingEta)}</span></div>
          </div>
        </div>
      </article>
    `;
  }

  function renderItems(order) {
    renderFilters(order);
    const items = order.items.filter((item) => state.filter === 'all' || item.status === state.filter);
    if (items.length === 0) {
      $('items-list').innerHTML = '<div class="list-group-item p-4 text-center text-secondary">В этой категории пока нет позиций.</div>';
      return;
    }
    $('items-list').innerHTML = items.map(renderItem).join('');
  }

  function renderSummary(order) {
    const hasOffers = order.matchedCount > 0;
    const totalAmount = $('total-amount');
    totalAmount.textContent = hasOffers ? formatMoney(order.totalKopecks) : '—';
    totalAmount.classList.toggle('text-secondary', !hasOffers);

    if (!hasOffers) {
      $('total-caption').textContent = 'Итог ещё не сформирован: позиции ожидают подбора';
    } else if (order.allMatched) {
      $('total-caption').textContent = `За все ${order.totalCount} ${plural(order.totalCount, ['позицию', 'позиции', 'позиций'])}`;
    } else {
      $('total-caption').textContent = `По ${order.matchedCount} ${plural(order.matchedCount, ['подобранной позиции', 'подобранным позициям', 'подобранным позициям'])} из ${order.totalCount}`;
    }

    const percent = order.totalCount > 0 ? Math.round((order.matchedCount / order.totalCount) * 100) : 0;
    const progressBar = $('progress-bar');
    progressBar.style.width = `${percent}%`;
    progressBar.className = `progress-bar${order.allMatched ? ' bg-success' : ''}`;
    $('progress-wrapper').setAttribute('aria-valuenow', String(percent));
    $('progress-text').textContent = `${order.matchedCount} из ${order.totalCount}`;

    const notice = $('total-notice');
    if (!hasOffers) {
      notice.className = 'alert alert-warning small mb-3';
      notice.innerHTML = 'Итог ещё не сформирован: ни одна позиция пока не подобрана. Сумма появится после подбора товаров.';
    } else if (order.pendingCount > 0) {
      const pending = order.items.filter((item) => item.status === 'pending');
      notice.className = 'alert alert-warning small mb-3';
      if (pending.length === 1) {
        const item = pending[0];
        notice.innerHTML = `
          <strong>Итог предварительный.</strong>
          Позиция №${item.position} «${esc(item.clientName)}» ещё подбирается и не входит в сумму.
          После её подбора итог изменится.
          <a class="alert-link" href="#item-${item.position}">Перейти к позиции</a>
        `;
      } else {
        notice.innerHTML = `
          <strong>Итог предварительный.</strong>
          Ещё ${pending.length} ${plural(pending.length, ['позиция', 'позиции', 'позиций'])} ${plural(pending.length, ['подбирается', 'подбираются', 'подбираются'])} и не ${plural(pending.length, ['входит', 'входят', 'входят'])} в сумму.
          После ${plural(pending.length, ['её подбора', 'их подбора', 'их подбора'])} итог изменится.
        `;
      }
    } else {
      notice.className = 'alert alert-success small mb-3';
      notice.innerHTML = `<strong>Итог окончательный.</strong> Все ${order.totalCount} ${plural(order.totalCount, ['позиция', 'позиции', 'позиций'])} подобраны, цены зафиксированы.`;
    }

    const actions = $('invoice-actions');
    if (order.invoice.available) {
      const downloadName = `invoice-${order.invoice.number || order.number}.pdf`;
      actions.innerHTML = `
        <a class="btn btn-primary btn-lg d-flex align-items-center justify-content-center gap-2"
           href="${esc(order.invoice.downloadUrl)}" download="${esc(downloadName)}">
          ${ICONS.download}<span>Скачать счёт PDF</span>
        </a>
      `;
      $('invoice-meta').textContent = `Счёт № ${order.invoice.number} · PDF · учебный документ`;
    } else {
      actions.innerHTML = '<button class="btn btn-outline-secondary btn-lg" type="button" disabled>Счёт пока не выставлен</button>';
      $('invoice-meta').textContent = 'Счёт появится, когда начнётся подбор товаров.';
    }

    $('summary-invoice').textContent = order.invoice.available ? `№ ${order.invoice.number}` : '—';
    const paymentMeta = PAYMENT_META[order.paymentStatus] ?? PAYMENT_META.not_issued;
    $('summary-payment').innerHTML = `<span class="badge ${paymentMeta.badge}">${esc(paymentMeta.label)}</span>`;

    const shippingTerms = [...new Set(
      order.items
        .filter((item) => item.status === 'matched' && item.shippingEta)
        .map((item) => item.shippingEta),
    )];
    $('summary-shipping').textContent = shippingTerms.length > 0 ? shippingTerms.join(' · ') : '—';

    $('summary-note').textContent = order.invoice.note || 'Учебный счёт. Не для реальных платежей.';
  }

  function renderPayer(order) {
    const payer = order.payer;
    $('payer-details').innerHTML = `
      <dt class="col-sm-4 text-secondary fw-normal">Покупатель и плательщик</dt>
      <dd class="col-sm-8 fw-semibold mb-0">${esc(payer.name)}</dd>
      <dt class="col-sm-4 text-secondary fw-normal">ИНН / КПП</dt>
      <dd class="col-sm-8 mb-0">${esc(payer.inn)} / ${esc(payer.kpp)}</dd>
      <dt class="col-sm-4 text-secondary fw-normal">Адрес</dt>
      <dd class="col-sm-8 mb-0">${esc(payer.address)}</dd>
      <dt class="col-sm-4 text-secondary fw-normal">Email</dt>
      <dd class="col-sm-8 mb-0 text-break-anywhere"><a href="mailto:${esc(payer.email)}">${esc(payer.email)}</a></dd>
    `;
    const note = $('payer-note');
    note.innerHTML = payer.isFictional
      ? `<span class="badge text-bg-light border me-1">Учебные данные</span>${esc(payer.note || 'Вымышленные учебные реквизиты. Не для реальных платежей.')}`
      : esc(payer.note || '');
  }

  function renderEvents(order) {
    const events = order.events ?? [];
    if (events.length === 0) {
      $('events-list').innerHTML = '<li class="small text-secondary">Событий пока нет.</li>';
      return;
    }
    $('events-list').innerHTML = events.map((event, index) => {
      const isLast = index === events.length - 1;
      const kindLabel = EVENT_KIND_LABELS[event.kind] ?? 'Событие';
      return `
        <li class="d-flex gap-2${isLast ? '' : ' pb-3 mb-3 border-bottom'}">
          <span class="timeline-dot kind-${esc(event.kind)}" aria-hidden="true"></span>
          <div class="flex-grow-1">
            <div class="d-flex flex-wrap justify-content-between gap-2 mb-1">
              <span class="fw-semibold small">${esc(event.title)}</span>
              <span class="small text-secondary text-nowrap">${esc(formatDateTime(event.createdAt))}</span>
            </div>
            ${event.details ? `<p class="small text-secondary mb-1">${esc(event.details)}</p>` : ''}
            <span class="badge text-bg-light border fw-normal">${esc(kindLabel)}</span>
          </div>
        </li>
      `;
    }).join('');
  }

  function renderScenarios() {
    const list = $('scenario-list');
    if (!state.order) return;
    list.innerHTML = state.scenarios.map((scenario) => {
      const active = scenario.key === state.order.scenario;
      return `
        <button type="button"
                class="list-group-item list-group-item-action text-start${active ? ' active' : ''}"
                data-scenario="${esc(scenario.key)}"
                ${active ? 'aria-current="true"' : ''}
                ${state.busy ? 'disabled' : ''}>
          <span class="d-flex justify-content-between align-items-start gap-2 fw-semibold">
            <span>${esc(scenario.label)}</span>
            ${active ? '<span class="badge text-bg-light flex-shrink-0">Текущее</span>' : ''}
          </span>
          <span class="d-block small mt-1 ${active ? 'text-white-50' : 'text-secondary'}">${esc(scenario.hint)}</span>
        </button>
      `;
    }).join('');
  }

  function render() {
    const order = state.order;
    if (!order) return;
    $('loading').classList.add('d-none');
    $('load-error').classList.add('d-none');
    $('app').classList.remove('d-none');
    document.title = `Заявка №${order.number} — Кабинет покупателя`;

    renderHeader(order);
    renderStepper(order);
    renderCurrentStatus(order);
    renderPaymentPanel(order);
    renderItems(order);
    renderSummary(order);
    renderPayer(order);
    renderEvents(order);
    renderScenarios();
  }

  function closeDemoPanel() {
    const panel = $('demoPanel');
    const instance = window.bootstrap?.Offcanvas.getInstance(panel);
    if (instance) {
      instance.hide();
    }
  }

  async function applyScenario(key) {
    if (state.busy || !state.order) return;
    if (key === state.order.scenario) {
      closeDemoPanel();
      return;
    }
    state.busy = true;
    const errorBox = $('scenario-error');
    errorBox.classList.add('d-none');
    renderScenarios();

    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(state.order.number)}/demo-scenario`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario: key }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(payload?.error || `Ошибка сервера (${response.status})`);
      }
      state.order = payload;
      state.filter = 'all';
      render();
      const scenario = state.scenarios.find((item) => item.key === key);
      announce(`Состояние заявки изменено: ${scenario?.label ?? key}`);
      closeDemoPanel();
    } catch (error) {
      errorBox.textContent = `Не удалось применить состояние: ${error.message}`;
      errorBox.classList.remove('d-none');
    } finally {
      state.busy = false;
      renderScenarios();
    }
  }

  function bindEvents() {
    $('item-filters').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-filter]');
      if (!button || !state.order) return;
      state.filter = button.dataset.filter;
      renderItems(state.order);
    });

    $('scenario-list').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-scenario]');
      if (!button) return;
      applyScenario(button.dataset.scenario);
    });

    $('retry-button').addEventListener('click', () => {
      loadOrder(state.orderNumber);
    });
  }

  function showLoadError(message) {
    $('loading').classList.add('d-none');
    $('app').classList.add('d-none');
    $('load-error').classList.remove('d-none');
    $('load-error-text').textContent = message;
  }

  async function loadOrder(number) {
    $('loading').classList.remove('d-none');
    $('load-error').classList.add('d-none');
    $('app').classList.add('d-none');

    try {
      const orderResponse = await fetch(`/api/orders/${encodeURIComponent(number)}`, {
        headers: { Accept: 'application/json' },
      });
      const orderPayload = await orderResponse.json().catch(() => null);
      if (!orderResponse.ok) {
        if (orderResponse.status === 404) {
          throw new Error(`Заявка №${number} не найдена. Проверьте номер или откройте демо-заявку №${DEFAULT_ORDER_NUMBER}.`);
        }
        throw new Error(orderPayload?.error || `Ошибка загрузки заявки (${orderResponse.status})`);
      }

      let scenarios = [];
      try {
        const scenariosResponse = await fetch('/api/scenarios', { headers: { Accept: 'application/json' } });
        if (scenariosResponse.ok) {
          scenarios = (await scenariosResponse.json()).scenarios ?? [];
        }
      } catch {
        scenarios = [];
      }

      state.order = orderPayload;
      state.scenarios = scenarios;
      state.filter = 'all';
      render();
    } catch (error) {
      showLoadError(error.message || 'Проверьте подключение к серверу и попробуйте ещё раз.');
    }
  }

  function init() {
    const match = window.location.pathname.match(/^\/order\/([^/]+)\/?$/);
    if (match) {
      try {
        state.orderNumber = decodeURIComponent(match[1]);
      } catch {
        state.orderNumber = DEFAULT_ORDER_NUMBER;
      }
    }
    bindEvents();
    loadOrder(state.orderNumber);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
