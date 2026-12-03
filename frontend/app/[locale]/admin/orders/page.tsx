"use client";

import { useCallback, useEffect, useState, useRef, type CSSProperties } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import {
  createAndShipEcontOrder,
  getAdminOrders,
  updateOrderStatus,
} from "@/lib/api";
import { ApiError } from "@/lib/api-client";
import { useLocalizedError } from "@/lib/useLocalizedError";
import { cn, formatPrice } from "@/lib/utils";
import { Skeleton } from "@/components/ui/Skeleton";
import { Portal } from "@/components/ui/Portal";
import { useOperationalLabel } from "@/lib/useOperationalLabel";
import {
  ShipOrderModal,
  type ShipTrackingInput,
} from "@/components/admin/ShipOrderModal";
import type {
  AdminOrderAccountingFilter,
  OrderResponse,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from "@/lib/types";

const STATUS_FILTERS: (OrderStatus | "")[] = [
  "",
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "return_in_transit",
  "returned",
  "cancelled",
];

const PAYMENT_STATUS_FILTERS: (PaymentStatus | "")[] = [
  "",
  "pending",
  "paid",
  "cod_pending",
  "failed",
  "review_required",
  "refund_pending",
  "partially_refunded",
  "refunded",
  "dispute_open",
  "dispute_won",
  "dispute_lost",
];

const PAYMENT_METHOD_FILTERS: (PaymentMethod | "")[] = [
  "",
  "card",
  "cod",
  "bank_transfer",
];

const ACCOUNTING_FILTERS: (AdminOrderAccountingFilter | "")[] = [
  "",
  "missing_document_reference",
  "unresolved_exception",
  "payout_mismatch",
  "cod_settlement_pending",
  "refund_document_missing",
  "vat_review_required",
  "missing_batch_assignment",
  "missing_inventory_movement",
  "missing_cogs_row",
  "valuation_exception",
  "return_inventory_review_pending",
];

type OrderView = "all" | "needs_attention" | "awaiting_payment" | "returns" | "accounting" | "custom";

type DateRangeFilter = "" | "today" | "last_7_days" | "last_30_days";

const ORDER_VIEWS: Exclude<OrderView, "custom">[] = [
  "all",
  "needs_attention",
  "awaiting_payment",
  "returns",
  "accounting",
];

const DATE_RANGE_FILTERS: DateRangeFilter[] = ["", "today", "last_7_days", "last_30_days"];

const STATUS_COLORS: Record<OrderStatus, string> = {
  pending: "bg-amber-100 text-amber-800",
  confirmed: "bg-blue-100 text-blue-800",
  shipped: "bg-purple-100 text-purple-800",
  delivered: "bg-green-100 text-green-800",
  return_in_transit: "bg-orange-100 text-orange-800",
  returned: "bg-slate-100 text-slate-700",
  cancelled: "bg-red-100 text-red-800",
};

const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["shipped", "cancelled"],
  shipped: ["delivered", "return_in_transit"],
  delivered: ["return_in_transit"],
  return_in_transit: ["returned"],
  returned: [],
  cancelled: [],
};

const PAYMENT_STATUS_COLORS: Record<PaymentStatus, string> = {
  pending: "bg-amber-100 text-amber-800",
  paid: "bg-green-100 text-green-800",
  cod_pending: "bg-gray-100 text-gray-700",
  failed: "bg-red-100 text-red-800",
  review_required: "bg-amber-100 text-amber-800",
  refund_pending: "bg-blue-100 text-blue-800",
  partially_refunded: "bg-blue-100 text-blue-800",
  refunded: "bg-blue-100 text-blue-800",
  dispute_open: "bg-red-100 text-red-800",
  dispute_won: "bg-green-100 text-green-800",
  dispute_lost: "bg-red-100 text-red-800",
};

type DropdownOption<Value extends string> = {
  value: Value;
  label: string;
};

interface DropdownMenuProps<Value extends string> {
  ariaLabel: string;
  buttonClassName?: string;
  containerClassName?: string;
  disabled?: boolean;
  label: string;
  menuItemClassName?: string;
  onSelect: (value: Value) => void;
  openButtonClassName?: string;
  options: DropdownOption<Value>[];
  selectedValue?: Value;
}

function DropdownMenu<Value extends string>({
  ariaLabel,
  buttonClassName,
  containerClassName,
  disabled,
  label,
  menuItemClassName,
  options,
  openButtonClassName,
  onSelect,
  selectedValue,
}: DropdownMenuProps<Value>) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuElement, setMenuElement] = useState<HTMLDivElement | null>(null);
  const attachMenu = useCallback((element: HTMLDivElement | null) => {
    menuRef.current = element;
    setMenuElement(element);
  }, []);
  const openAtEnd = useRef(false);

  useEffect(() => {
    if (disabled) setIsOpen(false);
  }, [disabled]);

  useEffect(() => {
    if (!isOpen || !menuElement) return;

    function updateMenuPosition() {
      const trigger = triggerRef.current;
      if (!trigger) return;

      const rect = trigger.getBoundingClientRect();
      const viewportWidth = window.innerWidth || rect.width;
      const viewportHeight = window.innerHeight || 720;
      const menuWidth = Math.min(rect.width, Math.max(0, viewportWidth - 16));
      const menu = menuRef.current;
      const height = menu ? menu.scrollHeight + menu.offsetHeight - menu.clientHeight : 260;
      const anchorTop = Math.max(8, Math.min(rect.top, viewportHeight - 8));
      const anchorBottom = Math.max(8, Math.min(rect.bottom, viewportHeight - 8));
      const below = Math.max(0, viewportHeight - anchorBottom - 8);
      const above = Math.max(0, anchorTop - 8);
      const openUp = height > below && above > below;
      const available = openUp ? above : below;
      const menuHeight = Math.min(height, available);
      setMenuStyle({
        left: Math.max(8, Math.min(rect.left, viewportWidth - menuWidth - 8)),
        position: "fixed",
        top: openUp ? Math.max(8, anchorTop - menuHeight) : anchorBottom,
        width: menuWidth,
        maxHeight: available,
        overflowY: "auto",
      });
    }

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setIsOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }

    updateMenuPosition();
    // Start only after the portal attaches its DOM; an opening frame can happen
    // before Portal mounts, especially when rendering is delayed.
    const focusFrame = requestAnimationFrame(() => {
      updateMenuPosition();
      const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>("button");
      if (!buttons?.length) return;
      const selected = Array.from(buttons).find((button) => button.dataset.value === selectedValue);
      const target = selected ?? buttons[openAtEnd.current ? buttons.length - 1 : 0];
      target?.focus();
      target?.scrollIntoView?.({ block: "nearest" });
    });
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);

    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [isOpen, menuElement, options.length, selectedValue]);

  return (
    <div className={cn("inline-flex", containerClassName)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        onClick={() => {
          openAtEnd.current = false;
          setIsOpen((open) => !open);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            openAtEnd.current = event.key === "ArrowUp";
            setIsOpen(true);
          }
        }}
        className={cn(
          buttonClassName,
          disabled && "cursor-not-allowed opacity-50",
          isOpen && openButtonClassName
        )}
      >
        <span className="truncate">{label}</span>
        <span
          aria-hidden="true"
          className={cn(
            "text-[10px] text-soft-brown/70 transition-transform duration-fast",
            isOpen && "rotate-180"
          )}
        >
          ▾
        </span>
      </button>

      {isOpen && (
        <Portal>
          <div
            ref={attachMenu}
            role="menu"
            aria-label={ariaLabel}
            style={menuStyle}
            onKeyDown={(event) => {
              const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
              const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
              let next = index;
              if (event.key === "ArrowDown") next = (index + 1) % buttons.length;
              else if (event.key === "ArrowUp") next = (index - 1 + buttons.length) % buttons.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = buttons.length - 1;
              else if (event.key === "Tab") {
                event.preventDefault();
                const focusable = Array.from(document.querySelectorAll<HTMLElement>(
                  'a[href], button, input, select, textarea, [tabindex]'
                )).filter((element) => element.tabIndex >= 0
                  && !element.matches(":disabled")
                  && !menuRef.current?.contains(element)
                  && !element.closest("[hidden], [inert]")
                  && getComputedStyle(element).display !== "none"
                  && getComputedStyle(element).visibility !== "hidden");
                const triggerIndex = focusable.indexOf(triggerRef.current!);
                setIsOpen(false);
                (focusable[triggerIndex + (event.shiftKey ? -1 : 1)] ?? triggerRef.current)?.focus();
                return;
              } else return;
              event.preventDefault();
              buttons[next]?.focus();
              buttons[next]?.scrollIntoView?.({ block: "nearest" });
            }}
            className="z-50 overflow-hidden rounded-b-brand border border-soft-brown/35 bg-warm-ivory py-1 shadow-xl ring-1 ring-charcoal/5"
          >
            {options.map((option) => (
              <button
                key={option.value || "all"}
                type="button"
                tabIndex={-1}
                role={selectedValue === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={selectedValue === undefined ? undefined : selectedValue === option.value}
                data-value={option.value}
                onClick={() => {
                  setIsOpen(false);
                  triggerRef.current?.focus();
                  onSelect(option.value);
                }}
                className={cn(
                  "flex h-9 w-full items-center gap-2 px-3 text-left text-xs font-medium text-soft-brown transition-colors duration-fast hover:bg-cream/55 hover:text-charcoal focus-visible:bg-cream/55 focus-visible:text-charcoal focus-visible:outline-none",
                  selectedValue === option.value && "bg-cream/55 text-charcoal",
                  menuItemClassName
                )}
              >
                {selectedValue !== undefined && (
                  <span aria-hidden="true" className="w-4 shrink-0 text-center">
                    {selectedValue === option.value ? "✓" : ""}
                  </span>
                )}
                <span className="truncate">{option.label}</span>
              </button>
            ))}
          </div>
        </Portal>
      )}
    </div>
  );
}

type TransitionOption = {
  status: OrderStatus;
  label: string;
};

interface StatusTransitionMenuProps {
  ariaLabel: string;
  disabled: boolean;
  label: string;
  options: TransitionOption[];
  onSelect: (status: OrderStatus) => void;
}

function StatusTransitionMenu({
  ariaLabel,
  disabled,
  label,
  options,
  onSelect,
}: StatusTransitionMenuProps) {
  return (
    <DropdownMenu
      ariaLabel={ariaLabel}
      disabled={disabled}
      label={label}
      options={options.map((option) => ({ value: option.status, label: option.label }))}
      onSelect={onSelect}
      buttonClassName={cn(
        "inline-flex h-9 min-w-[11.5rem] items-center justify-between gap-2 rounded-brand border border-champagne-beige/80 bg-warm-ivory px-3 text-xs font-medium text-soft-brown shadow-sm",
        "transition-colors duration-fast hover:border-soft-brown/30 hover:bg-cream hover:text-charcoal",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2 focus-visible:ring-offset-warm-ivory",
        "disabled:cursor-not-allowed disabled:opacity-50"
      )}
      openButtonClassName="rounded-b-none border-soft-brown/35 bg-warm-ivory shadow-none"
    />
  );
}

interface FilterDropdownProps<Value extends string> {
  label: string;
  onSelect: (value: Value) => void;
  options: DropdownOption<Value>[];
  value: Value;
}

function FilterDropdown<Value extends string>({
  label,
  onSelect,
  options,
  value,
}: FilterDropdownProps<Value>) {
  const selectedLabel = options.find((option) => option.value === value)?.label ?? label;

  return (
    <div className="space-y-1">
      <p className="text-xs font-semibold uppercase text-soft-brown">{label}</p>
      <DropdownMenu
        ariaLabel={label}
        containerClassName="w-full"
        label={selectedLabel}
        options={options}
        selectedValue={value}
        onSelect={onSelect}
        buttonClassName={cn(
          "inline-flex h-10 w-full items-center justify-between gap-2 rounded-brand border border-champagne-beige bg-warm-ivory px-3 text-sm font-normal text-charcoal shadow-sm",
          "transition-colors duration-fast hover:border-soft-brown/30 hover:bg-cream",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2 focus-visible:ring-offset-warm-ivory"
        )}
        openButtonClassName="rounded-b-none border-soft-brown/35 bg-warm-ivory shadow-none"
        menuItemClassName="text-sm"
      />
    </div>
  );
}

function formatDate(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale === "bg" ? "bg-BG" : "en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain || !local) return email;
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

function orderDateBounds(range: DateRangeFilter): { createdFrom?: string; createdBefore?: string } {
  if (!range) return {};
  const start = new Date();
  if (range === "today") {
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return { createdFrom: start.toISOString(), createdBefore: end.toISOString() };
  }
  start.setDate(start.getDate() - (range === "last_7_days" ? 7 : 30));
  return { createdFrom: start.toISOString() };
}

export default function AdminOrdersPage() {
  const t = useTranslations("admin");
  const tStatus = useTranslations("orders.status");
  const tPayment = useTranslations("orders.payment");
  const tMethod = useTranslations("checkout.delivery.method");
  const tCourier = useTranslations("checkout.delivery.courier");
  const tDisplay = useTranslations("checkout.delivery.display");
  const operationalLabel = useOperationalLabel();
  const locale = useLocale();
  const getLocalizedError = useLocalizedError();
  const [orders, setOrders] = useState<OrderResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const requestGeneration = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [orderView, setOrderView] = useState<OrderView>("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [dateRangeFilter, setDateRangeFilter] = useState<DateRangeFilter>("");
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "">("");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<PaymentStatus | "">("");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<PaymentMethod | "">("");
  const [accountingFilter, setAccountingFilter] = useState<AdminOrderAccountingFilter | "">("");
  const [isAdvancedFiltersOpen, setIsAdvancedFiltersOpen] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  // Order awaiting the shipping form (tracking is required before we ship).
  const [shippingOrder, setShippingOrder] = useState<OrderResponse | null>(null);
  const queryKey = JSON.stringify([page, orderSearch.trim(), dateRangeFilter, statusFilter,
    paymentStatusFilter, paymentMethodFilter, accountingFilter]);
  const isCurrentQuery = loadedQuery === queryKey;
  const displayedOrders = isCurrentQuery ? orders : [];
  const pageCount = Math.max(1, Math.ceil(total / 100));

  // Invalidate synchronously in event handlers, including the debounce window.
  function invalidateQuery(resetPage = true) {
    requestGeneration.current += 1;
    setReloadToken((value) => value + 1);
    setIsLoading(true);
    setLoadFailed(false);
    setError(null);
    setShippingOrder(null);
    if (resetPage) setPage(1);
  }

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(orderSearch.trim()), 300);
    return () => clearTimeout(timer);
  }, [orderSearch]);

  const isPresetView = orderView !== "all" && orderView !== "custom";
  const activeFilterLabels = [
    isPresetView
      ? t(`orderViews.${orderView}` as Parameters<typeof t>[0])
      : null,
    !isPresetView && statusFilter ? tStatus(statusFilter) : null,
    !isPresetView && paymentStatusFilter
      ? tPayment(`status.${paymentStatusFilter}` as Parameters<typeof tPayment>[0])
      : null,
    !isPresetView && paymentMethodFilter
      ? tPayment(`method.${paymentMethodFilter}` as Parameters<typeof tPayment>[0])
      : null,
    !isPresetView && accountingFilter
      ? t(`accountingFilters.${accountingFilter}` as Parameters<typeof t>[0])
      : null,
    dateRangeFilter ? t(`dateRanges.${dateRangeFilter}` as Parameters<typeof t>[0]) : null,
    orderSearch.trim() ? `${t("search")}: ${orderSearch.trim()}` : null,
  ].filter((label): label is string => Boolean(label));

  const dateRangeOptions: DropdownOption<DateRangeFilter>[] = DATE_RANGE_FILTERS.map((filter) => ({
    value: filter,
    label: filter ? t(`dateRanges.${filter}` as Parameters<typeof t>[0]) : t("dateRanges.all"),
  }));

  const statusOptions: DropdownOption<OrderStatus | "">[] = STATUS_FILTERS.map((filter) => ({
    value: filter,
    label: filter ? tStatus(filter) : t("all"),
  }));

  const paymentStatusOptions: DropdownOption<PaymentStatus | "">[] = PAYMENT_STATUS_FILTERS.map((filter) => ({
    value: filter,
    label: filter ? tPayment(`status.${filter}` as Parameters<typeof tPayment>[0]) : t("all"),
  }));

  const paymentMethodOptions: DropdownOption<PaymentMethod | "">[] = PAYMENT_METHOD_FILTERS.map((filter) => ({
    value: filter,
    label: filter ? tPayment(`method.${filter}` as Parameters<typeof tPayment>[0]) : t("all"),
  }));

  const accountingOptions: DropdownOption<AdminOrderAccountingFilter | "">[] = ACCOUNTING_FILTERS.map((filter) => ({
    value: filter,
    label: filter ? t(`accountingFilters.${filter}` as Parameters<typeof t>[0]) : t("all"),
  }));

  function handleViewChange(view: Exclude<OrderView, "custom">) {
    invalidateQuery();
    setOrderView(view);
    setStatusFilter("");
    setPaymentStatusFilter("");
    setPaymentMethodFilter("");
    setAccountingFilter("");

    if (view === "needs_attention") {
      setPaymentStatusFilter("review_required");
    } else if (view === "awaiting_payment") {
      setPaymentStatusFilter("pending");
    } else if (view === "returns") {
      setStatusFilter("return_in_transit");
    } else if (view === "accounting") {
      setAccountingFilter("unresolved_exception");
    }
  }

  function clearFilters() {
    invalidateQuery();
    setOrderView("all");
    setOrderSearch("");
    setDateRangeFilter("");
    setStatusFilter("");
    setPaymentStatusFilter("");
    setPaymentMethodFilter("");
    setAccountingFilter("");
  }

  useEffect(() => {
    const generation = ++requestGeneration.current;
    if (debouncedSearch !== orderSearch.trim()) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && generation === requestGeneration.current;
    async function loadOrders() {
      setIsLoading(true);
      setLoadFailed(false);
      setError(null);
      try {
        const args: Parameters<typeof getAdminOrders> = [page, 100];
        if (statusFilter) args[2] = statusFilter;
        if (paymentStatusFilter || paymentMethodFilter || accountingFilter) {
          args[2] = statusFilter || undefined;
          args[3] = paymentStatusFilter || undefined;
          args[4] = paymentMethodFilter || undefined;
          args[5] = accountingFilter || undefined;
        }
        if (debouncedSearch || dateRangeFilter) {
          args[7] = { search: debouncedSearch || undefined, ...orderDateBounds(dateRangeFilter) };
        }
        const data = await getAdminOrders(...args);
        if (!isCurrent()) return;
        const lastPage = Math.max(1, Math.ceil(data.total / 100));
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setOrders(data.items);
        setTotal(data.total);
        setLoadedQuery(queryKey);
      } catch (err) {
        if (!isCurrent()) return;
        setLoadFailed(true);
        setLoadedQuery(null);
        setError(err instanceof ApiError ? getLocalizedError(err.code) : t("errors.loadOrders"));
      } finally {
        if (isCurrent()) setIsLoading(false);
      }
    }
    void loadOrders();
    return () => { cancelled = true; };
  }, [page, debouncedSearch, orderSearch, dateRangeFilter, statusFilter, paymentStatusFilter,
    paymentMethodFilter, accountingFilter, reloadToken, queryKey, getLocalizedError, t]);

  async function handleStatusChange(
    order: OrderResponse,
    newStatus: OrderStatus,
    tracking?: ShipTrackingInput
  ) {
    const generation = requestGeneration.current;
    setUpdatingId(order.id);
    setError(null);
    setOrders((prev) => prev.map((item) => item.id === order.id
      ? { ...item, status: newStatus, ...(tracking ?? {}) } : item));
    try {
      await updateOrderStatus(order.id, newStatus, tracking);
      invalidateQuery(false);
    } catch (err) {
      if (generation !== requestGeneration.current) return;
      setOrders((prev) => prev.map((item) => item.id === order.id ? order : item));
      setError(err instanceof ApiError ? getLocalizedError(err.code) : t("errors.updateOrderStatus"));
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleEcontCreateAndShip(order: OrderResponse) {
    const generation = requestGeneration.current;
    setUpdatingId(order.id);
    setError(null);
    try {
      await createAndShipEcontOrder(order.id);
      invalidateQuery(false);
    } catch (err) {
      if (generation !== requestGeneration.current) return;
      setError(err instanceof ApiError ? getLocalizedError(err.code) : t("errors.updateOrderStatus"));
    } finally {
      setUpdatingId(null);
    }
  }

  // Known courier integrations can create/reuse shipment numbers themselves;
  // manual carriers still need tracking data before the shipped transition.
  function handleTransitionSelected(order: OrderResponse, newStatus: OrderStatus) {
    if (newStatus === "shipped") {
      if (order.delivery_courier === "speedy") {
        handleStatusChange(order, newStatus);
        return;
      }
      if (order.delivery_courier === "econt") {
        if (order.tracking_number || order.courier_shipment_number) {
          handleStatusChange(order, newStatus);
          return;
        }
        handleEcontCreateAndShip(order);
        return;
      }
      setShippingOrder(order);
      return;
    }
    handleStatusChange(order, newStatus);
  }

  return (
    <div>
      <div className="mb-8">
        <div className="flex items-center gap-2">
          <h1 className="font-heading text-2xl font-semibold text-charcoal">
            {t("orders")}
          </h1>
        </div>
      </div>

      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap gap-2" aria-label={t("orderViewsLabel")}>
          {ORDER_VIEWS.map((view) => (
            <button
              key={view}
              type="button"
              onClick={() => handleViewChange(view)}
              className={cn(
                "rounded-pill px-4 py-1.5 text-sm font-medium transition-colors duration-fast",
                orderView === view
                  ? "bg-muted-gold text-charcoal"
                  : "bg-champagne-beige/50 text-soft-brown hover:bg-champagne-beige"
              )}
              aria-pressed={orderView === view}
            >
              {t(`orderViews.${view}` as Parameters<typeof t>[0])}
            </button>
          ))}
        </div>

        <div className="rounded-brand border border-champagne-beige bg-cream p-4">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(16rem,1fr)_minmax(9rem,11rem)_minmax(10rem,12rem)_minmax(11rem,13rem)_auto] xl:items-end">
            <label className="text-xs font-semibold uppercase text-soft-brown">
              {t("search")}
              <input
                type="search"
                value={orderSearch}
                onChange={(event) => { invalidateQuery(); setOrderSearch(event.target.value); }}
                placeholder={t("searchOrdersPlaceholder")}
                className="mt-1 h-10 w-full rounded-brand border border-champagne-beige bg-warm-ivory px-3 text-sm font-normal normal-case text-charcoal placeholder:text-soft-brown/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown"
              />
            </label>

            <FilterDropdown
              label={t("dateRange")}
              value={dateRangeFilter}
              options={dateRangeOptions}
              onSelect={(value) => { invalidateQuery(); setDateRangeFilter(value); }}
            />

            <FilterDropdown
              label={t("status")}
              value={statusFilter}
              options={statusOptions}
              onSelect={(value) => {
                invalidateQuery();
                setOrderView("custom");
                setStatusFilter(value);
              }}
            />

            <FilterDropdown
              label={t("paymentStatus")}
              value={paymentStatusFilter}
              options={paymentStatusOptions}
              onSelect={(value) => {
                invalidateQuery();
                setOrderView("custom");
                setPaymentStatusFilter(value);
              }}
            />

            <button
              type="button"
              onClick={() => setIsAdvancedFiltersOpen((open) => !open)}
              aria-expanded={isAdvancedFiltersOpen}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-brand border border-champagne-beige bg-warm-ivory px-4 text-sm font-medium text-charcoal transition-colors duration-fast hover:bg-champagne-beige/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown"
            >
              {t("filters")}
              {activeFilterLabels.length > 0 && (
                <span className="rounded-pill bg-muted-gold px-2 py-0.5 text-xs text-charcoal">
                  {activeFilterLabels.length}
                </span>
              )}
            </button>
          </div>

          {isAdvancedFiltersOpen && (
            <div className="mt-4 grid gap-3 border-t border-champagne-beige pt-4 md:grid-cols-2">
              <FilterDropdown
                label={t("paymentMethod")}
                value={paymentMethodFilter}
                options={paymentMethodOptions}
                onSelect={(value) => {
                  invalidateQuery();
                  setOrderView("custom");
                  setPaymentMethodFilter(value);
                }}
              />

              <FilterDropdown
                label={t("accountingFilter")}
                value={accountingFilter}
                options={accountingOptions}
                onSelect={(value) => {
                  invalidateQuery();
                  setOrderView("custom");
                  setAccountingFilter(value);
                }}
              />
            </div>
          )}

          {activeFilterLabels.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase text-soft-brown">
                {t("activeFilters")}
              </span>
              {activeFilterLabels.map((label) => (
                <span
                  key={label}
                  className="rounded-pill bg-champagne-beige/60 px-3 py-1 text-xs font-medium text-soft-brown"
                >
                  {label}
                </span>
              ))}
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-pill px-3 py-1 text-xs font-medium text-charcoal underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown"
              >
                {t("clearFilters")}
              </button>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-brand border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
          {loadFailed && <button type="button" className="ml-3 underline" onClick={() => {
            invalidateQuery(false);
          }}>{t("retry")}</button>}
        </div>
      )}

      {/* Orders Table */}
      <div className="relative overflow-x-auto rounded-brand border border-champagne-beige bg-cream">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-champagne-beige bg-champagne-beige/30">
              <th className="px-4 py-3 font-medium text-charcoal">{t("orderId")}</th>
              <th className="px-4 py-3 font-medium text-charcoal">{t("customer")}</th>
              <th className="px-4 py-3 font-medium text-charcoal">{tDisplay("sectionTitle")}</th>
              <th className="px-4 py-3 font-medium text-charcoal">{t("total")}</th>
              <th className="px-4 py-3 font-medium text-charcoal">{t("status")}</th>
              <th className="px-4 py-3 font-medium text-charcoal">{tPayment("sectionTitle")}</th>
              <th className="px-4 py-3 font-medium text-charcoal">{t("accountingColumn")}</th>
              <th className="px-4 py-3 font-medium text-charcoal">{t("date")}</th>
              <th className="px-4 py-3 font-medium text-charcoal">{t("actions")}</th>
            </tr>
          </thead>
          <tbody aria-busy={isLoading || (!isCurrentQuery && !loadFailed)}>
            {isLoading || (!isCurrentQuery && !loadFailed) ? (
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i} className="border-b border-champagne-beige/50">
                  <td className="px-4 py-3"><Skeleton className="h-4 w-20" /></td>
                  <td className="px-4 py-3"><Skeleton className="h-4 w-32" /></td>
                  <td className="px-4 py-3"><Skeleton className="h-4 w-28" /></td>
                  <td className="px-4 py-3"><Skeleton className="h-4 w-16" /></td>
                  <td className="px-4 py-3"><Skeleton className="h-5 w-20" /></td>
                  <td className="px-4 py-3"><Skeleton className="h-5 w-20" /></td>
                  <td className="px-4 py-3"><Skeleton className="h-5 w-24" /></td>
                  <td className="px-4 py-3"><Skeleton className="h-4 w-24" /></td>
                  <td className="px-4 py-3"><Skeleton className="h-8 w-28" /></td>
                </tr>
              ))
            ) : loadFailed ? null : displayedOrders.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-soft-brown">
                  {t("noOrders")}
                </td>
              </tr>
            ) : (
              displayedOrders.map((order) => (
                <tr
                  key={order.id}
                  className="border-b border-champagne-beige/50 last:border-0"
                >
                  <td className="px-4 py-3 font-mono text-xs text-soft-brown">
                    <Link
                      href={`/admin/orders/${order.id}`}
                      className="transition-colors duration-fast hover:text-charcoal hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown"
                    >
                      {order.order_number || `${order.id.slice(0, 8)}...`}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-charcoal">
                    <span title={order.customer_email}>
                      {maskEmail(order.customer_email)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-soft-brown">
                    {order.delivery_method ? (
                      <div className="flex flex-col gap-0.5">
                        <span className="text-charcoal">
                          {tMethod(order.delivery_method)}
                          {order.delivery_courier && (
                            <span className="text-soft-brown"> · {tCourier(order.delivery_courier)}</span>
                          )}
                        </span>
                        {order.delivery_details && "office_name" in order.delivery_details && (
                          <span className="truncate max-w-[16rem]" title={order.delivery_details.office_name}>
                            {order.delivery_details.office_type === "apt" ? "🔐 " : "📦 "}
                            {order.delivery_details.office_name}
                          </span>
                        )}
                        {order.delivery_details && "street" in order.delivery_details && (
                          <span className="truncate max-w-[16rem]" title={`${order.delivery_details.street}, ${order.delivery_details.city}`}>
                            {order.delivery_details.street}, {order.delivery_details.city}
                          </span>
                        )}
                        {(order.delivery_courier === "speedy" || order.tracking_carrier === "speedy") && (
                          <Link
                            href={`/admin/speedy?order_id=${order.id}`}
                            className="text-xs font-medium text-charcoal underline-offset-2 hover:underline"
                          >
                            {t("speedyDiagnostics")}
                          </Link>
                        )}
                      </div>
                    ) : (
                      <span className="text-soft-brown/50">{tDisplay("none")}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-soft-brown">
                    {formatPrice(order.total_cents)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-pill px-2.5 py-0.5 text-xs font-medium capitalize",
                        STATUS_COLORS[order.status]
                      )}
                    >
                      {tStatus(order.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1">
                      <span className="text-xs text-soft-brown">
                        {tPayment(`method.${order.payment_method}` as Parameters<typeof tPayment>[0])}
                      </span>
                      {order.payment_status && (
                        <span className={cn(
                          "inline-flex items-center rounded-pill px-2 py-0.5 text-xs font-medium",
                          PAYMENT_STATUS_COLORS[order.payment_status]
                        )}>
                          {tPayment(`status.${order.payment_status}` as Parameters<typeof tPayment>[0])}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-soft-brown">
                    <div className="flex flex-col gap-1">
                      <span className={cn(
                        "inline-flex w-fit rounded-pill px-2 py-0.5 font-medium",
                        order.accounting_readiness_status === "blocked"
                          ? "bg-red-100 text-red-800"
                          : order.accounting_readiness_status === "ready"
                            ? "bg-green-100 text-green-800"
                            : "bg-amber-100 text-amber-800"
                      )}>
                        {operationalLabel(order.accounting_readiness_status ?? "unreviewed")}
                      </span>
                      <span>{operationalLabel(order.document_reference_status ?? "not_required")}</span>
                      {Boolean(order.blocking_exception_count) && (
                        <span>{t("blockingExceptions", { count: order.blocking_exception_count ?? 0 })}</span>
                      )}
                      {order.finance_hub_links?.period_href && (
                        <Link href={order.finance_hub_links.period_href} className="font-medium text-charcoal underline-offset-2 hover:underline">
                          {t("openFinanceHub")}
                        </Link>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-soft-brown">
                    {formatDate(order.created_at, locale)}
                  </td>
                  <td className="px-4 py-3">
                    {VALID_TRANSITIONS[order.status].length > 0 ? (
                      <StatusTransitionMenu
                        ariaLabel={t("updateStatusForOrder", { id: order.id.slice(0, 8) })}
                        disabled={updatingId !== null || isLoading}
                        label={t("updateStatus")}
                        options={VALID_TRANSITIONS[order.status].map((status) => ({
                          status,
                          label: tStatus(status),
                        }))}
                        onSelect={(status) => handleTransitionSelected(order, status)}
                      />
                    ) : (
                      <span className="text-xs text-soft-brown/50">
                        {t("noActions")}
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {isCurrentQuery && !isLoading && !loadFailed && (
        <nav aria-label={t("ordersPagination")} className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-soft-brown">
          <p role="status">{t("orderResultsRange", {
            from: total === 0 ? 0 : (page - 1) * 100 + 1,
            to: Math.min(page * 100, total), total,
          })}</p>
          <div className="flex items-center gap-3">
            <button type="button" disabled={page <= 1} className="rounded-brand border px-3 py-2 disabled:opacity-40"
              onClick={() => { invalidateQuery(false); setPage((value) => value - 1); }}>{t("previousPage")}</button>
            <span>{t("orderPagePosition", { page, pages: pageCount })}</span>
            <button type="button" disabled={page >= pageCount} className="rounded-brand border px-3 py-2 disabled:opacity-40"
              onClick={() => { invalidateQuery(false); setPage((value) => value + 1); }}>{t("nextPage")}</button>
          </div>
        </nav>
      )}

      {shippingOrder && (
        <ShipOrderModal
          orderId={shippingOrder.id}
          deliveryCourier={shippingOrder.delivery_courier}
          isSubmitting={updatingId === shippingOrder.id}
          onCancel={() => setShippingOrder(null)}
          onConfirm={(tracking) =>
            handleStatusChange(shippingOrder, "shipped", tracking)
          }
        />
      )}
    </div>
  );
}
