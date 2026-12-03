import React from "react";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "../test-utils";

const mockPush = vi.fn();
const mockDeliveryMode = { real: false };

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ replace: vi.fn(), push: mockPush }),
  usePathname: () => "/",
}));

const mockCartState = {
  items: [
    {
      product_id: "lavender-dream",
      product: { id: "lavender-dream", name: "Lavender Dream", description: null, safety_warnings: null, care_instructions: null, materials: null, days_to_craft: null, price_cents: 2500, effective_price_cents: 2000, discount_percent: null, discount_active: false, category: null, category_name: null, product_type: "candles", product_type_name: "Candles", labels: [], images: [], video: null, primary_image_url: "/img.jpg", primary_thumbnail_url: "/img.jpg", stock: 5, can_order: true, available_now: true, availability_status: "in_stock", ships_when_complete: true, is_active: true, is_featured: false, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" },
      quantity: 1,
      added_at: "2026-01-01T00:00:00Z",
    },
  ],
  unavailable_items: [] as { product_id: string; product_name: string; reason: string }[],
  total_cents: 2000,
  item_count: 1,
  isLoading: false,
  error: null,
  isDrawerOpen: false,
  addToCart: vi.fn(),
  updateQuantity: vi.fn(),
  removeItem: vi.fn(),
  openDrawer: vi.fn(),
  closeDrawer: vi.fn(),
  refreshCart: vi.fn(),
  dismissError: vi.fn(),
};

vi.mock("@/contexts/CartContext", () => ({
  useCart: () => mockCartState,
}));

vi.mock("@/contexts/CookieConsentContext", () => ({
  useCookieConsent: () => ({ analytics: true }),
}));

vi.mock("@/lib/analytics", () => ({
  trackAnalytics: vi.fn(),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: null, isLoading: false, error: null }),
}));

vi.mock("@/lib/api", () => ({
  createOrder: vi.fn(),
  getPublicPaymentSettings: vi.fn(),
  getDeliveryCities: vi.fn().mockResolvedValue(["София"]),
  getDeliveryPlaces: vi.fn().mockResolvedValue([{ name: "София", region: null, postal_code: "1000" }]),
  getDeliveryOffices: vi.fn().mockResolvedValue([]),
  calculateShipping: vi.fn().mockResolvedValue({
    quotes: [
      {
        courier: "speedy",
        cents: 500,
        estimated_delivery_days: 2,
        is_fallback: false,
        price_source: "live",
        quoted_at: "2026-07-31 12:00:00",
      },
    ],
  }),
  getDeliverySettings: vi.fn().mockResolvedValue({
    speedy_office_enabled: true,
    speedy_door_enabled: true,
    econt_office_enabled: true,
    econt_door_enabled: true,
    cod_enabled: true,
    card_enabled: true,
    bank_transfer_enabled: true,
    updated_at: "2026-07-31 12:00:00",
  }),
}));

vi.mock("@/components/checkout/DeliverySection", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/checkout/DeliverySection")>();
  return ({
  DeliverySection: (props: React.ComponentProps<typeof actual.DeliverySection>) => {
    const { onChange } = props;
    React.useEffect(() => {
      if (mockDeliveryMode.real) return;
      onChange({
        method: "office",
        office: {
          courier: "speedy",
          office_id: "SP-1",
          office_name: "Speedy Office 1",
          office_type: "office",
          city: "Sofia",
          phone: "+359888123456",
        },
        door: null,
      });
    }, [onChange]);
    if (mockDeliveryMode.real) return <actual.DeliverySection {...props} />;
    return <div data-testid="delivery-section">
      <button type="button" onClick={() => onChange({ method: "door", door: {
        courier: "econt", city: "София", postal_code: "1000", street: "Street 1", phone: "+359888123456",
      } })}>Choose Econt Sofia</button>
      <button type="button" onClick={() => onChange({ method: "door", door: {
        courier: "speedy", city: "София", postal_code: "1000", street: "Street 1", phone: "+359888123456",
      } })}>Choose Speedy Sofia</button>
      <button type="button" onClick={() => onChange({ method: "door", door: {
        courier: "speedy", city: "Пловдив", postal_code: "4000", street: "Street 1", phone: "+359888123456",
      } })}>Choose Plovdiv</button>
      <button type="button" onClick={() => onChange({ method: "door", door: {
        courier: "speedy", city: "", postal_code: "", street: "Street 1", phone: "+359888123456",
      } })}>Clear city</button>
    </div>;
  },
  validateDelivery: actual.validateDelivery,
  });
});

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("next/image", () => ({
  default: ({ alt = "", ...props }: Record<string, unknown>) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={String(alt)} {...props} />
  ),
}));

import { calculateShipping, createOrder, getPublicPaymentSettings } from "@/lib/api";
import CheckoutPage from "@/app/[locale]/checkout/page";

const mockedCreateOrder = vi.mocked(createOrder);
const mockedGetPublicPaymentSettings = vi.mocked(getPublicPaymentSettings);

describe("Checkout Page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDeliveryMode.real = false;
    mockedGetPublicPaymentSettings.mockResolvedValue({
      card_payments_enabled: false,
      pay_on_delivery_enabled: true,
      pay_on_delivery_max_cents: 5000,
      bank_transfer_enabled: false,
      available_payment_methods: ["cod"],
    });
    mockCartState.isLoading = false;
    mockCartState.items = [
      {
        product_id: "lavender-dream",
        product: { id: "lavender-dream", name: "Lavender Dream", description: null, safety_warnings: null, care_instructions: null, materials: null, days_to_craft: null, price_cents: 2500, effective_price_cents: 2000, discount_percent: null, discount_active: false, category: null, category_name: null, product_type: "candles", product_type_name: "Candles", labels: [], images: [], video: null, primary_image_url: "/img.jpg", primary_thumbnail_url: "/img.jpg", stock: 5, can_order: true, available_now: true, availability_status: "in_stock", ships_when_complete: true, is_active: true, is_featured: false, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" },
        quantity: 1,
        added_at: "2026-01-01T00:00:00Z",
      },
    ];
    mockCartState.unavailable_items = [];
    mockCartState.item_count = 1;
    mockCartState.total_cents = 2000;
  });

  it("redirects to /products when cart is empty", () => {
    mockCartState.items = [];
    mockCartState.item_count = 0;
    renderWithIntl(<CheckoutPage />);
    expect(mockPush).toHaveBeenCalledWith("/products");
  });

  it("shows email validation error on blur with invalid email", async () => {
    renderWithIntl(<CheckoutPage />);
    const emailInput = screen.getByLabelText(/email/i);
    fireEvent.change(emailInput, { target: { value: "not-an-email" } });
    fireEvent.blur(emailInput);
    await waitFor(() => {
      expect(screen.getByText("Please enter a valid email address")).toBeInTheDocument();
    });
  });

  it("shows 'Email is required' on submit with empty email", async () => {
    renderWithIntl(<CheckoutPage />);
    const submitButtons = screen.getAllByRole("button", { name: /place order/i });
    fireEvent.click(submitButtons[0]!);
    await waitFor(() => {
      expect(screen.getByText("Email is required")).toBeInTheDocument();
    });
  });

  it("shows 'Name is required' on submit with empty name", async () => {
    renderWithIntl(<CheckoutPage />);
    const emailInput = screen.getByLabelText(/email/i);
    fireEvent.change(emailInput, { target: { value: "test@example.com" } });

    const submitButtons = screen.getAllByRole("button", { name: /place order/i });
    fireEvent.click(submitButtons[0]!);

    await waitFor(() => {
      expect(screen.getByText("Name is required")).toBeInTheDocument();
    });
  });

  it("shows legal disclosures, privacy links, and effective-price summary", async () => {
    renderWithIntl(<CheckoutPage />);

    const termsLinks = screen.getAllByRole("link", { name: "Terms & Conditions" });
    expect(termsLinks).toHaveLength(1);
    for (const link of termsLinks) {
      expect(link).toHaveAttribute("href", "/terms");
    }
    const privacyLinks = screen.getAllByRole("link", { name: "Privacy Policy" });
    expect(privacyLinks).toHaveLength(1);
    for (const link of privacyLinks) {
      expect(link).toHaveAttribute("href", "/privacy");
    }
    expect(screen.getAllByText(/process your contact and delivery data/i)).toHaveLength(1);
    await waitFor(() => {
      expect(screen.getByText("1 × €20.00")).toBeInTheDocument();
    });
    expect(screen.getAllByText("€20.00").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Shipping")).toBeInTheDocument();
    expect(screen.getByText("€4.00")).toBeInTheDocument();
    expect(screen.getByText("€24.00")).toBeInTheDocument();
    expect(calculateShipping).not.toHaveBeenCalled();
  });

  it("renders the order summary before the submit action", async () => {
    renderWithIntl(<CheckoutPage />);
    const summary = await screen.findByRole("heading", { name: "Order Summary" });
    const submit = screen.getByRole("button", { name: "Place Order" });

    expect(
      Boolean(summary.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING)
    ).toBe(true);
  });

  it("shows unavailable cart items in checkout and blocks submission until removed", async () => {
    mockCartState.unavailable_items = [
      { product_id: "old-candle", product_name: "Old Candle", reason: "deactivated" },
    ];
    renderWithIntl(<CheckoutPage />);

    expect(await screen.findByText("Old Candle")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

    await waitFor(() => {
      expect(
        screen.getAllByText("Some items are no longer available. Please review your cart.").length
      ).toBeGreaterThanOrEqual(1);
    });
    expect(mockedCreateOrder).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(mockCartState.removeItem).toHaveBeenCalledWith("old-candle");
  });

  it("renders enabled payment methods from backend settings", async () => {
    mockedGetPublicPaymentSettings.mockResolvedValue({
      card_payments_enabled: true,
      pay_on_delivery_enabled: true,
      pay_on_delivery_max_cents: 5000,
      bank_transfer_enabled: false,
      available_payment_methods: ["card", "cod"],
    });

    renderWithIntl(<CheckoutPage />);

    expect(await screen.findByRole("radio", { name: "Card (pay online)" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Cash on delivery" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Bank transfer" })).not.toBeInTheDocument();
    expect(
      screen.getByText("Your items are reserved for 15 minutes while you complete card payment.")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Payment is collected when your order is delivered. Available up to €50.00.")
    ).toBeInTheDocument();
  });

  it("shows unavailable payment message when backend exposes no methods", async () => {
    mockedGetPublicPaymentSettings.mockResolvedValue({
      card_payments_enabled: false,
      pay_on_delivery_enabled: false,
      pay_on_delivery_max_cents: 5000,
      bank_transfer_enabled: false,
      available_payment_methods: [],
    });

    renderWithIntl(<CheckoutPage />);

    expect(
      await screen.findByText("Payment is currently unavailable. Please contact us to place this order.")
    ).toBeInTheDocument();
  });

  it.each([
    [4599, 5000, false],
    [4600, 5000, false],
    [4601, 5000, true],
    [4999, 5000, true],
    [5000, 5000, false],
    [2000, 2300, true],
  ])("checks COD against subtotal %i plus shipping and configured cap %i", async (subtotal, limit, disabled) => {
    mockCartState.total_cents = subtotal;
    mockedGetPublicPaymentSettings.mockResolvedValue({
      card_payments_enabled: true,
      pay_on_delivery_enabled: true,
      pay_on_delivery_max_cents: limit,
      bank_transfer_enabled: false,
      available_payment_methods: ["cod", "card"],
    });
    renderWithIntl(<CheckoutPage />);
    const cod = await screen.findByRole("radio", { name: "Cash on delivery" });
    if (disabled) {
      expect(cod).toBeDisabled();
      expect(cod).not.toBeChecked();
      expect(screen.getByRole("radio", { name: "Card (pay online)" })).not.toBeChecked();
      expect(cod).toHaveAccessibleDescription(/including delivery/i);
    } else {
      expect(cod).toBeEnabled();
      expect(cod).toBeChecked();
    }
  });

  it("requires an explicit payment choice after delivery makes COD ineligible", async () => {
    mockCartState.total_cents = 4500;
    mockedGetPublicPaymentSettings.mockResolvedValue({
      card_payments_enabled: true,
      pay_on_delivery_enabled: true,
      pay_on_delivery_max_cents: 5000,
      bank_transfer_enabled: false,
      available_payment_methods: ["cod", "card"],
    });
    renderWithIntl(<CheckoutPage />);
    const cod = await screen.findByRole("radio", { name: "Cash on delivery" });
    expect(cod).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Choose Plovdiv" }));
    expect(cod).toBeDisabled();
    expect(cod).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Card (pay online)" })).not.toBeChecked();
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "test@example.com" } });
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "Test Buyer" } });
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
    expect(mockedCreateOrder).not.toHaveBeenCalled();
    expect(await screen.findByText("Please select an available payment method.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Choose Speedy Sofia" }));
    expect(cod).toBeEnabled();
    expect(cod).not.toBeChecked();
    fireEvent.click(cod);
    expect(cod).toBeChecked();
    expect(screen.queryByText("Please select an available payment method.")).not.toBeInTheDocument();
  });

  it("focuses the summary and links to reachable delivery errors, updating them on correction", async () => {
    mockDeliveryMode.real = true;
    const scrollIntoView = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      const user = userEvent.setup();
      renderWithIntl(<CheckoutPage />);
      await user.type(screen.getByLabelText(/email/i), "test@example.com");
      await user.type(screen.getByLabelText(/name/i), "Test Buyer");
      await user.click(screen.getByRole("button", { name: "Place Order" }));
      expect(screen.getByRole("heading", { name: "Please correct the following errors" }).parentElement).toHaveFocus();
      await user.click(screen.getByRole("link", { name: "Delivery method: Please select a delivery method" }));
      expect(document.getElementById("delivery-method-group")).toHaveFocus();
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "instant" });
      await user.click(screen.getByRole("radio", { name: "Door delivery" }));
      expect(screen.queryByText("Please select a delivery method")).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Courier: Please select a courier" })).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Place Order" }));
      await user.click(screen.getByRole("link", { name: "Courier: Please select a courier" }));
      expect(document.getElementById("delivery-courier-group")).toHaveFocus();
      await user.click(screen.getByRole("radio", { name: "Speedy" }));
      await user.click(screen.getByRole("button", { name: "Place Order" }));
      const city = screen.getByRole("combobox", { name: "City *" });
      await user.click(screen.getByRole("link", { name: "City: City is required" }));
      expect(city).toHaveFocus();
      expect(city).toHaveAccessibleDescription("City is required");
      await user.type(city, "Соф");
      await screen.findByRole("option", { name: "София" });
      await user.keyboard("{ArrowDown}{Enter}");
      expect(screen.queryByText("City is required")).not.toBeInTheDocument();
      expect(screen.queryByText("Postal code is required")).not.toBeInTheDocument();
      await user.type(screen.getByLabelText("Street and number *"), "Street 1");
      const phone = screen.getByLabelText("Phone for courier *");
      expect(phone).toHaveAccessibleDescription("Phone number is required");
      await user.type(phone, "+359888123456");
      expect(phone).not.toHaveAttribute("aria-invalid");
      expect(screen.queryByText("Phone number is required")).not.toBeInTheDocument();
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it("successful submission calls createOrder and navigates", async () => {
    mockedCreateOrder.mockResolvedValue({
      id: "order-abc",
      status: "pending",
      payment_method: "cod",
      payment_status: "cod_pending",
      stripe_checkout_url: null,
      items_total_cents: 2500,
      shipping_cents: 0,
      shipping_price_source: "live",
      shipping_is_fallback: false,
      total_cents: 2500,
      customer_email: "test@example.com",
      customer_name: "Test Buyer",
      delivery_method: null,
      delivery_courier: null,
      delivery_details: null,
      notes: null,
      items: [{ product_id: "lavender-dream", product_name: "Lavender Dream", price_cents: 2500, quantity: 1 }],
      tracking_number: null,
      tracking_carrier: null,
      tracking_url: null,
      courier_status: null,
      label_url: null,
      created_at: "2026-07-01T00:00:00Z",
      updated_at: "2026-07-01T00:00:00Z",
    });

    renderWithIntl(<CheckoutPage />);
    const emailInput = screen.getByLabelText(/email/i);
    fireEvent.change(emailInput, { target: { value: "test@example.com" } });
    const nameInput = screen.getByLabelText(/name/i);
    fireEvent.change(nameInput, { target: { value: "Test Buyer" } });

    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "Cash on delivery" })).toBeChecked();
    });

    const submitButtons = screen.getAllByRole("button", { name: /place order/i });
    fireEvent.click(submitButtons[0]!);

    await waitFor(() => {
      expect(mockedCreateOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          customer_email: "test@example.com",
          customer_name: "Test Buyer",
          payment_method: "cod",
          shipping_cents: 400,
          shipping_price_source: "fixed",
          shipping_is_fallback: false,
          shipping_quoted_at: null,
        })
      );
    });
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/orders/order-abc/confirmation");
    });
  });

  it("keeps the return token when card checkout falls back to confirmation", async () => {
    mockedGetPublicPaymentSettings.mockResolvedValue({
      card_payments_enabled: true,
      pay_on_delivery_enabled: false,
      pay_on_delivery_max_cents: 5000,
      bank_transfer_enabled: false,
      available_payment_methods: ["card"],
    });
    mockedCreateOrder.mockResolvedValue({
      id: "order-card",
      status: "pending",
      payment_method: "card",
      payment_status: "pending",
      payment_return_token: "return-token",
      stripe_checkout_url: null,
      items_total_cents: 2500,
      shipping_cents: 0,
      shipping_price_source: "live",
      shipping_is_fallback: false,
      total_cents: 2500,
      customer_email: "test@example.com",
      customer_name: "Test Buyer",
      delivery_method: null,
      delivery_courier: null,
      delivery_details: null,
      notes: null,
      items: [{ product_id: "lavender-dream", product_name: "Lavender Dream", price_cents: 2500, quantity: 1 }],
      tracking_number: null,
      tracking_carrier: null,
      tracking_url: null,
      courier_status: null,
      label_url: null,
      created_at: "2026-07-01T00:00:00Z",
      updated_at: "2026-07-01T00:00:00Z",
    });

    renderWithIntl(<CheckoutPage />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "test@example.com" } });
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "Test Buyer" } });

    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "Card (pay online)" })).toBeChecked();
    });

    fireEvent.click(screen.getAllByRole("button", { name: /place order/i })[0]!);

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith(
        "/orders/order-card/confirmation?token=return-token"
      );
    });
  });
  it.each([
    ["Choose Speedy Sofia", 400, "€24.00"],
    ["Choose Plovdiv", 600, "€26.00"],
  ])("submits the current fee immediately after %s", async (choice, cents, total) => {
    mockedCreateOrder.mockRejectedValue(new Error("Local test failure"));
    renderWithIntl(<CheckoutPage />);
    await screen.findByRole("radio", { name: "Cash on delivery" });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "test@example.com" } });
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "Test Buyer" } });
    fireEvent.click(screen.getByRole("button", { name: "Choose Econt Sofia" }));
    fireEvent.click(screen.getByRole("button", { name: choice }));
    expect(screen.getByText(total)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
    expect(mockedCreateOrder).toHaveBeenCalledWith(expect.objectContaining({ shipping_cents: cents, shipping_price_source: "fixed" }));
    expect(calculateShipping).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Place Order" })).toBeEnabled());
  });

  it("clearing a destination immediately makes shipping pending and blocks submission", async () => {
    renderWithIntl(<CheckoutPage />);
    await screen.findByRole("radio", { name: "Cash on delivery" });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "test@example.com" } });
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "Test Buyer" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear city" }));
    expect(screen.queryByText("€4.00")).not.toBeInTheDocument();
    expect(screen.getByText("Select a delivery destination")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
    expect(mockedCreateOrder).not.toHaveBeenCalled();
  });

  it("updates immediately when the cart crosses the free-shipping threshold in either direction", () => {
    const { rerender } = renderWithIntl(<CheckoutPage />);
    expect(screen.getByText("€4.00")).toBeInTheDocument();
    mockCartState.total_cents = 5000;
    rerender(<CheckoutPage />);
    expect(screen.queryByText("€4.00")).not.toBeInTheDocument();
    expect(screen.getByText("Free", { exact: true })).toBeInTheDocument();
    mockCartState.total_cents = 4999;
    rerender(<CheckoutPage />);
    expect(screen.getByText("€4.00")).toBeInTheDocument();
    expect(screen.getByText("€53.99")).toBeInTheDocument();
    expect(calculateShipping).not.toHaveBeenCalled();
  });

});
