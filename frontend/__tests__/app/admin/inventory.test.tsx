import React from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "../../test-utils";
import type {
  CogsLedgerListResponse,
  InventoryClosePreviewResponse,
  InventoryMovementListResponse,
  InventoryValuationSettingsResponse,
  MaterialDetailResponse,
  MaterialListResponse,
  ProductionBatchListResponse,
  RecipeVersionListResponse,
  ValuationLayerListResponse,
} from "@/lib/types";

const navigationMock = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => navigationMock.searchParams,
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<"a">) => <a href={href} {...props}>{children}</a>,
}));

vi.mock("@/lib/api", () => ({
  activateRecipe: vi.fn(),
  archiveRecipe: vi.fn(),
  cancelProductionBatch: vi.fn(),
  correctProductionBatch: vi.fn(),
  createMaterial: vi.fn(),
  createMaterialAdjustment: vi.fn(),
  createMaterialReceipt: vi.fn(),
  createProductionBatch: vi.fn(),
  createRecipe: vi.fn(),
  createRecipeCostSnapshot: vi.fn(),
  generateCogsRows: vi.fn(),
  generateValuationLayers: vi.fn(),
  getInventoryClosePreview: vi.fn(),
  getInventoryValuationSettings: vi.fn(),
  getMaterial: vi.fn(),
  listCogsRows: vi.fn(),
  listInventoryExceptions: vi.fn(),
  listInventoryMovements: vi.fn(),
  listMaterials: vi.fn(),
  listProductionBatches: vi.fn(),
  listRecipes: vi.fn(),
  listValuationLayers: vi.fn(),
  postProductionBatch: vi.fn(),
  recordOpeningBalance: vi.fn(),
  reviewRecipe: vi.fn(),
  updateInventoryValuationSettings: vi.fn(),
}));

import {
  activateRecipe,
  createMaterial,
  createMaterialAdjustment,
  createMaterialReceipt,
  createProductionBatch,
  createRecipe,
  generateCogsRows,
  generateValuationLayers,
  getInventoryClosePreview,
  getInventoryValuationSettings,
  getMaterial,
  listCogsRows,
  listInventoryExceptions,
  listInventoryMovements,
  listMaterials,
  listProductionBatches,
  listRecipes,
  listValuationLayers,
  postProductionBatch,
  recordOpeningBalance,
  updateInventoryValuationSettings,
} from "@/lib/api";
import { InventoryWorkspace } from "@/components/admin/inventory/InventoryWorkspace";
import InventoryCogsPage from "@/app/[locale]/admin/inventory/valuation/cogs/page";
import InventoryLayersPage from "@/app/[locale]/admin/inventory/valuation/layers/page";
import InventoryExceptionsPage from "@/app/[locale]/admin/inventory/valuation/exceptions/page";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const materialList: MaterialListResponse = {
  materials: [
    {
      id: "mat-wax",
      sku: "WAX-SOY",
      name: "Soy wax",
      category: "wax",
      stock_uom: "g",
      purchase_uom: "kg",
      purchase_to_stock_factor: 1000,
      preferred_supplier_name: "Candle Supplier",
      preferred_supplier_sku: null,
      reorder_threshold: 1000,
      active: true,
      lot_tracked: true,
      expiry_tracked: false,
      evidence_required: true,
      on_hand_quantity: 500,
      reorder_status: "below_threshold",
      open_exception_count: 1,
      latest_movement_at: "2026-08-01T10:00:00Z",
      notes: null,
      created_at: "2026-08-01T10:00:00Z",
      updated_at: "2026-08-01T10:00:00Z",
    },
  ],
  total: 1,
};

const materialDetail: MaterialDetailResponse = {
  ...materialList.materials[0]!,
  lots: [
    {
      id: "lot-1",
      material_id: "mat-wax",
      receipt_id: "receipt-1",
      supplier_lot: "LOT-1",
      expiry_date: null,
      use_by_date: null,
      received_quantity: 500,
      stock_uom: "g",
      remaining_quantity_snapshot: 500,
      unit_cost_amount: "0.02",
      currency: "EUR",
      supplier_name: "Candle Supplier",
      review_state: "needs_review",
      lot_status: "unknown",
      created_at: "2026-08-01T10:00:00Z",
      updated_at: "2026-08-01T10:00:00Z",
    },
  ],
  recent_movements: [
    {
      id: "mov-1",
      item_type: "material",
      item_id: "mat-wax",
      movement_type: "receipt",
      quantity_delta: 500,
      uom: "g",
      source_type: "material_receipt",
      source_id: "receipt-1",
      material_lot_id: "lot-1",
      actor_user_id: null,
      actor_email: null,
      reason: null,
      notes: null,
      review_state: "estimate",
      occurred_at: "2026-08-01T10:00:00Z",
      created_at: "2026-08-01T10:00:00Z",
    },
  ],
  exceptions: [
    {
      id: "exc-1",
      exception_type: "missing_receipt_evidence",
      severity: "blocking",
      target_type: "material",
      target_id: "mat-wax",
      source_type: "material_receipt",
      source_id: "receipt-1",
      status: "open",
      message: "Missing receipt evidence",
      created_at: "2026-08-01T10:00:00Z",
    },
  ],
};

const recipeList: RecipeVersionListResponse = {
  recipes: [
    {
      id: "recipe-1",
      product_id: "lavender-candle",
      version_label: "v1",
      status: "draft",
      effective_date: "2026-08-01",
      output_quantity: 24,
      output_uom: "unit",
      review_state: "estimate",
      accountant_reviewed: false,
      reviewed_by_admin_id: null,
      reviewed_at: null,
      notes: null,
      created_by_admin_id: null,
      updated_by_admin_id: null,
      components: [],
      latest_cost_snapshot: null,
      diagnostics: [],
      created_at: "2026-08-01T10:00:00Z",
      updated_at: "2026-08-01T10:00:00Z",
    },
  ],
  total: 1,
};

const batchList: ProductionBatchListResponse = {
  batches: [
    {
      id: "batch-1",
      batch_number: "B-001",
      product_id: "lavender-candle",
      recipe_version_id: "recipe-1",
      planned_output_quantity: 24,
      actual_output_quantity: null,
      output_uom: "unit",
      status: "draft",
      production_date: "2026-08-01",
      ready_date: null,
      cost_snapshot_id: null,
      variance_review_state: "not_reviewed",
      actor_user_id: null,
      notes: null,
      consumption: [
        {
          id: "cons-1",
          production_batch_id: "batch-1",
          recipe_component_id: null,
          material_id: "mat-wax",
          material_name: "Soy wax",
          material_lot_id: null,
          expected_quantity: 500,
          actual_quantity: null,
          waste_quantity: 0,
          uom: "g",
          unit_cost_amount: "0.02",
          currency: "EUR",
          movement_id: null,
          review_state: "draft",
          created_at: "2026-08-01T10:00:00Z",
          updated_at: "2026-08-01T10:00:00Z",
        },
      ],
      outputs: [],
      exceptions: [],
      created_by_admin_id: null,
      updated_by_admin_id: null,
      created_at: "2026-08-01T10:00:00Z",
      updated_at: "2026-08-01T10:00:00Z",
    },
  ],
  total: 1,
};

const settings: InventoryValuationSettingsResponse = {
  id: "default",
  ledger_mode: "setup",
  valuation_enabled: false,
  valuation_method: "weighted_average",
  effective_date: "2026-08-01",
  cogs_date_basis: "order_date",
  rounding_policy: "half_up_2dp",
  missing_cost_behavior: "block_official",
  included_cost_components: null,
  write_off_mapping: null,
  currency: "EUR",
  settings_version: 1,
  accountant_reviewed: false,
  reviewed_by_admin_id: null,
  reviewed_by_name: null,
  reviewed_at: null,
  review_notes: null,
  created_at: "2026-08-01T10:00:00Z",
  updated_at: "2026-08-01T10:00:00Z",
};

const movements: InventoryMovementListResponse = {
  movements: materialDetail.recent_movements,
  total: 1,
};

const layers: ValuationLayerListResponse = {
  layers: [
    {
      id: "layer-1",
      movement_id: "mov-1",
      item_type: "material",
      item_id: "mat-wax",
      quantity: 500,
      unit_value_amount: "0.02",
      total_value_cents: 1000,
      currency: "EUR",
      valuation_method: "weighted_average",
      source_type: "material_receipt",
      source_id: "receipt-1",
      valuation_date: "2026-08-01",
      review_state: "estimate",
      method_metadata_json: null,
      reversal_layer_id: null,
      created_at: "2026-08-01T10:00:00Z",
    },
  ],
  total: 1,
};

const cogs: CogsLedgerListResponse = {
  rows: [
    {
      id: "cogs-1",
      order_id: "order-1",
      order_number: "AM-001",
      order_item_key: "order-1:lavender-candle",
      product_id: "lavender-candle",
      quantity_sold: 1,
      cogs_date: "2026-08-01",
      unit_cost_amount: "2.50",
      total_cost_cents: 250,
      currency: "EUR",
      valuation_method: "weighted_average",
      source_movement_id: "mov-sale",
      source_valuation_layer_id: "layer-1",
      source_finished_batch_id: "batch-1",
      review_state: "estimate",
      reversal_cogs_id: null,
      created_at: "2026-08-01T10:00:00Z",
    },
  ],
  total: 1,
};

const closePreview: InventoryClosePreviewResponse = {
  period_start: "2026-08-01",
  period_end: "2026-08-31",
  currency: "EUR",
  valuation_method: "weighted_average",
  official: false,
  opening_value_cents: 0,
  receipts_value_cents: 1000,
  production_consumption_value_cents: -500,
  finished_output_value_cents: 750,
  sales_cogs_value_cents: -250,
  returns_value_cents: 0,
  adjustments_value_cents: 0,
  ending_value_cents: 1000,
  exception_count: 1,
  policy_snapshot: {},
};

function mockInventoryApi() {
  vi.mocked(listMaterials).mockResolvedValue(materialList);
  vi.mocked(getMaterial).mockResolvedValue(materialDetail);
  vi.mocked(listRecipes).mockResolvedValue(recipeList);
  vi.mocked(listProductionBatches).mockResolvedValue(batchList);
  vi.mocked(getInventoryValuationSettings).mockResolvedValue(settings);
  vi.mocked(listInventoryMovements).mockResolvedValue(movements);
  vi.mocked(listValuationLayers).mockResolvedValue(layers);
  vi.mocked(listCogsRows).mockResolvedValue(cogs);
  vi.mocked(listInventoryExceptions).mockResolvedValue(materialDetail.exceptions);
  vi.mocked(createMaterialReceipt).mockResolvedValue({} as never);
  vi.mocked(createMaterialAdjustment).mockResolvedValue(materialDetail.recent_movements[0]!);
  vi.mocked(createRecipe).mockResolvedValue(recipeList.recipes[0]!);
  vi.mocked(activateRecipe).mockResolvedValue(recipeList.recipes[0]!);
  vi.mocked(createProductionBatch).mockResolvedValue(batchList.batches[0]!);
  vi.mocked(postProductionBatch).mockResolvedValue(batchList.batches[0]!);
  vi.mocked(updateInventoryValuationSettings).mockResolvedValue(settings);
  vi.mocked(recordOpeningBalance).mockResolvedValue(layers.layers[0]!);
  vi.mocked(generateValuationLayers).mockResolvedValue(layers);
  vi.mocked(generateCogsRows).mockResolvedValue(cogs);
  vi.mocked(getInventoryClosePreview).mockResolvedValue(closePreview);
}

describe("Admin inventory workspace", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    navigationMock.searchParams = new URLSearchParams();
    mockInventoryApi();
  });

  it("keeps the purchase unit helper out of selectable unit choices", async () => {
    renderWithIntl(<InventoryWorkspace initialTab="materials" />);

    const purchaseUnit = (await screen.findByLabelText("Purchase unit")) as HTMLSelectElement;
    const purchaseUnitField = purchaseUnit.closest("div");
    expect(purchaseUnitField).not.toBeNull();
    fireEvent.click(within(purchaseUnitField as HTMLElement).getByRole("button", { name: "More information about Purchase unit" }));
    expect(screen.getByText("Optional. Unit from the supplier or invoice. Example: buy wax in kg, store it in g.")).toBeInTheDocument();

    const placeholder = Array.from(purchaseUnit.options).find((option) => option.value === "");
    expect(placeholder).toHaveTextContent("Bought in");
    expect(placeholder).toBeDisabled();
    expect(placeholder).toHaveAttribute("hidden");

    const selectableLabels = Array.from(purchaseUnit.options)
      .filter((option) => !option.disabled && !option.hidden)
      .map((option) => option.textContent);
    expect(selectableLabels).toContain("g");
    expect(selectableLabels).not.toContain("Bought in");
  });

  it("shows material detail and records receipt plus write-off movement", async () => {
    renderWithIntl(<InventoryWorkspace initialTab="materials" />);

    fireEvent.click(await screen.findByRole("button", { name: "Soy wax" }));
    expect(await screen.findByText("Movement history")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Quantity"), { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("button", { name: "Record receipt" }));
    await waitFor(() => expect(createMaterialReceipt).toHaveBeenCalledWith("mat-wax", expect.objectContaining({ quantity: 1000 })));

    fireEvent.change(screen.getByPlaceholderText("Quantity delta"), { target: { value: "-50" } });
    fireEvent.change(screen.getByPlaceholderText("Reason"), { target: { value: "Spoiled wax" } });
    fireEvent.click(screen.getByRole("button", { name: "Save stock change" }));
    await waitFor(() => expect(createMaterialAdjustment).toHaveBeenCalledWith("mat-wax", expect.objectContaining({ quantity_delta: -50 })));
  });

  it("creates recipe components and supports activation", async () => {
    renderWithIntl(<InventoryWorkspace initialTab="recipes" />);

    expect(await screen.findByText("lavender-candle")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Product code"), { target: { value: "lavender-candle" } });
    fireEvent.change(screen.getByPlaceholderText("Version label"), { target: { value: "v2" } });
    fireEvent.change(screen.getByPlaceholderText("Output quantity"), { target: { value: "24" } });
    fireEvent.change(screen.getByPlaceholderText("soy-wax,500,g,per_batch,3"), { target: { value: "mat-wax,500,g,per_batch,3" } });
    fireEvent.click(screen.getByRole("button", { name: "Create recipe" }));

    await waitFor(() => expect(createRecipe).toHaveBeenCalledWith(expect.objectContaining({ product_id: "lavender-candle" })));
    fireEvent.click(screen.getByRole("button", { name: "Activate" }));
    await waitFor(() => expect(activateRecipe).toHaveBeenCalledWith("recipe-1"));
  });

  it("creates and posts production batches", async () => {
    renderWithIntl(<InventoryWorkspace initialTab="batches" />);

    expect(await screen.findByText("B-001")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Batch number"), { target: { value: "B-002" } });
    fireEvent.change(screen.getByPlaceholderText("Product code"), { target: { value: "lavender-candle" } });
    fireEvent.change(screen.getByPlaceholderText("Planned output"), { target: { value: "24" } });
    fireEvent.click(screen.getByRole("button", { name: "Create batch" }));

    await waitFor(() => expect(createProductionBatch).toHaveBeenCalledWith(expect.objectContaining({ batch_number: "B-002" })));
    fireEvent.click(screen.getByRole("button", { name: "Mark produced" }));
    await waitFor(() => expect(postProductionBatch).toHaveBeenCalledWith("batch-1", expect.objectContaining({ actual_output_quantity: 24 })));
  });

  it("updates valuation settings, previews close, and generates layers and COGS", async () => {
    renderWithIntl(<InventoryWorkspace initialTab="valuation" />);

    expect(await screen.findByText("Stock value settings")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(updateInventoryValuationSettings).toHaveBeenCalled());

    fireEvent.change(screen.getByPlaceholderText("Item code"), { target: { value: "mat-wax" } });
    fireEvent.change(screen.getByPlaceholderText("Quantity"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Record opening balance" }));
    await waitFor(() => expect(recordOpeningBalance).toHaveBeenCalledWith(expect.objectContaining({ item_id: "mat-wax" })));

    fireEvent.click(screen.getByRole("button", { name: "Preview close" }));
    await waitFor(() => expect(getInventoryClosePreview).toHaveBeenCalled());
    expect(await screen.findByText("Ending value")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Calculate stock value" }));
    await waitFor(() => expect(generateValuationLayers).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Calculate sold cost" }));
    await waitFor(() => expect(generateCogsRows).toHaveBeenCalled());
  });

  it("filters movement ledger rows", async () => {
    renderWithIntl(<InventoryWorkspace initialTab="movements" />);

    expect(await screen.findByText("Receipt")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Item code"), { target: { value: "mat-wax" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    await waitFor(() => expect(listInventoryMovements).toHaveBeenLastCalledWith(expect.objectContaining({ itemId: "mat-wax" })));
  });

  it("applies inventory deep-link filters to valuation evidence tables", async () => {
    navigationMock.searchParams = new URLSearchParams(
      "item_type=finished_good&item_id=lavender-candle&product_id=lavender-candle&order_id=order-1&target_type=product&target_id=lavender-candle",
    );

    renderWithIntl(<InventoryWorkspace initialTab="valuation" />);

    await waitFor(() => {
      expect(listValuationLayers).toHaveBeenCalledWith({
        itemType: "finished_good",
        itemId: "lavender-candle",
      });
      expect(listCogsRows).toHaveBeenCalledWith({ productId: "lavender-candle", orderId: "order-1" });
      expect(listInventoryExceptions).toHaveBeenCalledWith({
        targetType: "product",
        targetId: "lavender-candle",
        sourceType: undefined,
        sourceId: undefined,
        orderId: "order-1",
      });
      expect(getMaterial).not.toHaveBeenCalled();
    });
  });

  it.each(["detail-first", "list-first"])("keeps the created material heading and receipt target aligned (%s)", async (order) => {
    const jar = { ...materialDetail, id: "mat-jar", name: "Review jar", stock_uom: "piece" as const };
    const listRefresh = deferred<MaterialListResponse>();
    const jarDetail = deferred<MaterialDetailResponse>();
    vi.mocked(createMaterial).mockResolvedValue(jar);
    vi.mocked(getMaterial).mockImplementation((id) => id === jar.id ? jarDetail.promise : Promise.resolve(materialDetail));
    renderWithIntl(<InventoryWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: "Soy wax" }));
    await screen.findByRole("heading", { name: "Soy wax" });
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "10" } });
    vi.mocked(listMaterials).mockReturnValueOnce(listRefresh.promise);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: jar.name } });
    fireEvent.click(screen.getByRole("button", { name: "Create material" }));
    await waitFor(() => expect(getMaterial).toHaveBeenCalledWith(jar.id));
    expect(screen.queryByRole("heading", { name: "Soy wax" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record receipt" })).not.toBeInTheDocument();
    if (order === "detail-first") {
      await act(async () => { jarDetail.resolve(jar); });
      expect(await screen.findByRole("button", { name: "Record receipt" })).toBeEnabled();
      await act(async () => { listRefresh.resolve(materialList); });
    } else {
      await act(async () => { listRefresh.resolve(materialList); });
      await act(async () => { jarDetail.resolve(jar); });
    }
    await waitFor(() => expect(screen.getByRole("button", { name: "Record receipt" })).toBeEnabled());
    expect(screen.getByRole("heading", { name: jar.name })).toBeInTheDocument();
    expect(screen.getByLabelText("Quantity")).toHaveValue(null);
    const receipt = screen.getByRole("button", { name: "Record receipt" }).closest("form")!;
    expect(within(receipt).getByLabelText("Stock unit")).toHaveValue("piece");
    fireEvent.change(within(receipt).getByLabelText("Quantity"), { target: { value: "2" } });
    fireEvent.submit(receipt);
    await waitFor(() => expect(createMaterialReceipt).toHaveBeenCalledWith(jar.id, expect.objectContaining({ quantity: 2, uom: "piece" })));
    expect(vi.mocked(getMaterial).mock.calls.filter(([id]) => id === materialDetail.id)).toHaveLength(1);
  });

  it.each(["success", "failure"])("ignores a late previous-material %s after selecting another material", async (result) => {
    const wax = deferred<MaterialDetailResponse>();
    const jar = { ...materialDetail, id: "mat-jar", name: "Jar", stock_uom: "piece" as const };
    vi.mocked(listMaterials).mockResolvedValue({ materials: [...materialList.materials, jar], total: 2 });
    vi.mocked(getMaterial).mockImplementation((id) => id === jar.id ? Promise.resolve(jar) : wax.promise);
    renderWithIntl(<InventoryWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: "Soy wax" }));
    expect(screen.queryByRole("button", { name: "Record receipt" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Jar" }));
    await screen.findByRole("heading", { name: "Jar" });
    await act(async () => { if (result === "success") wax.resolve(materialDetail); else wax.reject(new Error("Old wax failed")); });
    expect(screen.getByRole("heading", { name: "Jar" })).toBeInTheDocument();
    expect(screen.queryByText("Old wax failed")).not.toBeInTheDocument();
    const adjustment = screen.getByRole("button", { name: "Save stock change" }).closest("form")!;
    fireEvent.change(within(adjustment).getByLabelText("Quantity delta"), { target: { value: "-1" } });
    fireEvent.change(within(adjustment).getByLabelText("Reason"), { target: { value: "Broken jar" } });
    fireEvent.submit(adjustment);
    await waitFor(() => expect(createMaterialAdjustment).toHaveBeenCalledWith(jar.id, expect.objectContaining({ quantity_delta: -1, uom: "piece" })));
  });

  it("resets receipt and adjustment drafts when the selected material changes", async () => {
    const jar = { ...materialDetail, id: "mat-jar", name: "Jar", stock_uom: "piece" as const };
    vi.mocked(listMaterials).mockResolvedValue({ materials: [...materialList.materials, jar], total: 2 });
    vi.mocked(getMaterial).mockImplementation((id) => Promise.resolve(id === jar.id ? jar : materialDetail));
    renderWithIntl(<InventoryWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: "Soy wax" }));
    await screen.findByRole("heading", { name: "Soy wax" });
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("Quantity delta"), { target: { value: "-10" } });
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Wax-only reason" } });
    fireEvent.click(screen.getByRole("button", { name: "Jar" }));
    await screen.findByRole("heading", { name: "Jar" });
    expect(screen.getByLabelText("Quantity")).toHaveValue(null);
    expect(screen.getByLabelText("Quantity delta")).toHaveValue(null);
    expect(screen.getByLabelText("Reason")).toHaveValue("");
    const forms = ["Record receipt", "Save stock change"].map((name) => screen.getByRole("button", { name }).closest("form")!);
    for (const form of forms) expect(within(form).getByLabelText("Stock unit")).toHaveValue("piece");
  });

  it("does not expose mutation forms for mismatched or failed material detail and offers retry", async () => {
    vi.mocked(getMaterial).mockResolvedValueOnce({ ...materialDetail, id: "wrong-material" });
    renderWithIntl(<InventoryWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: "Soy wax" }));
    const retry = await screen.findByRole("button", { name: "Retry Material details" });
    expect(screen.queryByRole("button", { name: "Record receipt" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save stock change" })).not.toBeInTheDocument();
    expect(createMaterialReceipt).not.toHaveBeenCalled();
    expect(createMaterialAdjustment).not.toHaveBeenCalled();
    fireEvent.click(retry);
    expect(await screen.findByRole("button", { name: "Record receipt" })).toBeEnabled();
  });

  it("keeps healthy materials usable when unrelated valuation loading fails", async () => {
    vi.mocked(listValuationLayers).mockRejectedValue(new Error("Layers unavailable"));
    renderWithIntl(<InventoryWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: "Soy wax" }));
    expect(await screen.findByRole("button", { name: "Record receipt" })).toBeEnabled();
    expect(screen.queryByText("No materials yet.")).not.toBeInTheDocument();
    expect(screen.queryByText(/Layers unavailable/)).not.toBeInTheDocument();
  });

  it("retries only the failed valuation resource and distinguishes failure from empty", async () => {
    vi.mocked(listValuationLayers).mockRejectedValueOnce(new Error("Layers unavailable"));
    renderWithIntl(<InventoryWorkspace initialTab="valuation" />);
    const retry = await screen.findByRole("button", { name: "Retry Stock value rows" });
    expect(screen.queryByText("No stock value rows yet.")).not.toBeInTheDocument();
    expect(await screen.findByText("AM-001")).toBeInTheDocument();
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByText(/Layers unavailable/)).not.toBeInTheDocument());
    expect(listValuationLayers).toHaveBeenCalledTimes(2);
    expect(listMaterials).toHaveBeenCalledTimes(1);
    expect(listCogsRows).toHaveBeenCalledTimes(1);
  });

  it("never submits fallback settings after their initial load fails", async () => {
    vi.mocked(getInventoryValuationSettings).mockRejectedValueOnce(new Error("Settings unavailable"));
    renderWithIntl(<InventoryWorkspace initialTab="valuation" />);
    const retry = await screen.findByRole("button", { name: "Retry Stock value settings" });
    expect(screen.queryByRole("button", { name: "Save settings" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Record opening balance" })).toBeDisabled();
    fireEvent.submit(screen.getByRole("button", { name: "Record opening balance" }).closest("form")!);
    expect(recordOpeningBalance).not.toHaveBeenCalled();
    expect(updateInventoryValuationSettings).not.toHaveBeenCalled();
    fireEvent.click(retry);
    expect(await screen.findByRole("button", { name: "Save settings" })).toBeEnabled();
  });

  it("keeps receipt success separate from a failed refresh and prevents resubmission with unavailable detail", async () => {
    vi.mocked(getMaterial).mockResolvedValueOnce(materialDetail).mockRejectedValue(new Error("Detail refresh unavailable"));
    renderWithIntl(<InventoryWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: "Soy wax" }));
    const receipt = (await screen.findByRole("button", { name: "Record receipt" })).closest("form")!;
    vi.mocked(listMaterials).mockRejectedValue(new Error("List refresh unavailable"));
    fireEvent.change(within(receipt).getByLabelText("Quantity"), { target: { value: "2" } });
    fireEvent.submit(receipt);
    expect(await screen.findByText("Receipt recorded.")).toBeInTheDocument();
    expect(await screen.findByText(/Detail refresh unavailable/)).toBeInTheDocument();
    expect(screen.getByText(/Showing the last loaded data/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record receipt" })).not.toBeInTheDocument();
    expect(createMaterialReceipt).toHaveBeenCalledTimes(1);
  });

  it("hides recipe rows from an older filter and ignores late responses", async () => {
    const draft = deferred<typeof recipeList>();
    vi.mocked(listRecipes).mockImplementation(({ status } = {}) => status === "draft" ? draft.promise : Promise.resolve(recipeList));
    renderWithIntl(<InventoryWorkspace initialTab="recipes" />);
    await screen.findByText("lavender-candle");
    fireEvent.click(screen.getByRole("button", { name: "Draft" }));
    expect(screen.queryByText("lavender-candle")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Active" }));
    await screen.findByText("lavender-candle");
    await act(async () => { draft.resolve({ recipes: [{ ...recipeList.recipes[0]!, product_id: "stale-draft" }], total: 1 }); });
    expect(screen.queryByText("stale-draft")).not.toBeInTheDocument();
    expect(screen.getByText("lavender-candle")).toBeInTheDocument();
  });

  it.each([
    [InventoryCogsPage, "Sold-cost rows", "AM-001", "Stock value rows"],
    [InventoryLayersPage, "Stock value rows", "mat-wax", "Sold-cost rows"],
    [InventoryExceptionsPage, "Stock value warnings", "Missing receipt evidence", "Stock value rows"],
  ])("renders dedicated valuation routes without unrelated forms", async (Page, heading, content, otherHeading) => {
    navigationMock.searchParams = new URLSearchParams("order_id=order-1&item_type=material&item_id=mat-wax");
    renderWithIntl(<Page />);
    expect(screen.getByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
    expect((await screen.findAllByText(content, { exact: false })).length).toBeGreaterThan(0);
    expect(screen.queryByRole("heading", { name: otherHeading })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save settings" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Recipes" })).toHaveAttribute("href", "/admin/inventory/recipes?order_id=order-1&item_type=material&item_id=mat-wax");
  });

  it("uses route props for the active navigation and associated persistent labels", async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithIntl(<InventoryWorkspace initialTab="materials" />);
    expect(screen.getByRole("link", { name: "Materials" })).toHaveAttribute("aria-current", "page");
    const name = screen.getByLabelText("Name");
    await user.click(document.querySelector('label[for="' + name.id + '"]')!);
    expect(name).toHaveFocus();
    await user.type(name, "Wax");
    expect(screen.getByLabelText("Name")).toHaveValue("Wax");
    rerender(<InventoryWorkspace initialTab="recipes" />);
    expect(screen.getByRole("link", { name: "Recipes" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Materials" })).not.toHaveAttribute("aria-current");
    expect(screen.getByLabelText("Effective date")).toHaveAttribute("type", "date");
  });


  it.each(["materials", "recipes", "batches", "valuation", "movements"] as const)("associates every visible form control with a persistent label in %s", async (tab) => {
    const { container } = renderWithIntl(<InventoryWorkspace initialTab={tab} />);
    await waitFor(() => expect(container.querySelector('[aria-busy="true"]')).not.toBeInTheDocument());
    for (const control of container.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input,select,textarea")) {
      expect(control.labels?.length, "Missing label for " + control.name).toBeGreaterThan(0);
    }
  });

  it("preserves decimal and cents receipt payloads while describing their units", async () => {
    renderWithIntl(<InventoryWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: "Soy wax" }));
    const receipt = (await screen.findByRole("button", { name: "Record receipt" })).closest("form")!;
    const unitCost = within(receipt).getByLabelText("Unit cost");
    const totalCost = within(receipt).getByLabelText("Total cost, cents");
    expect(unitCost).toHaveAccessibleDescription(/decimal amount/);
    expect(totalCost).toHaveAccessibleDescription(/100 cents = EUR 1.00/);
    fireEvent.change(within(receipt).getByLabelText("Quantity"), { target: { value: "2" } });
    fireEvent.change(unitCost, { target: { value: "1.25" } });
    fireEvent.change(totalCost, { target: { value: "250" } });
    fireEvent.submit(receipt);
    await waitFor(() => expect(createMaterialReceipt).toHaveBeenCalledWith(materialDetail.id, expect.objectContaining({ unit_cost_amount: "1.25", total_cost_cents: 250, currency: "EUR" })));
  });

  it("retains saved settings read-only when their refresh fails", async () => {
    vi.mocked(getInventoryValuationSettings).mockResolvedValueOnce(settings).mockRejectedValue(new Error("Settings refresh unavailable"));
    renderWithIntl(<InventoryWorkspace initialTab="valuation" />);
    const save = await screen.findByRole("button", { name: "Save settings" });
    const form = save.closest("form")!;
    fireEvent.submit(form);
    expect(await screen.findByText("Stock value settings saved.")).toBeInTheDocument();
    await screen.findByText(/Settings refresh unavailable/);
    expect(save).toBeDisabled();
    expect(screen.getByLabelText("Stock mode")).toBeDisabled();
    fireEvent.submit(form);
    expect(updateInventoryValuationSettings).toHaveBeenCalledTimes(1);
  });

  it("renders operational inventory terms in Bulgarian", async () => {
    vi.mocked(listInventoryMovements).mockResolvedValue({ movements: [{ ...movements.movements[0]!, review_state: "unreviewed" }], total: 1 });
    renderWithIntl(<InventoryWorkspace initialTab="movements" />, { locale: "bg" });
    expect(await screen.findByText("Непроверено")).toBeInTheDocument();
    expect(screen.getByText("Доставка")).toBeInTheDocument();
    expect(screen.queryByText("unreviewed")).not.toBeInTheDocument();
  });


  it("does not let a pending unrelated refresh block another verified receipt", async () => {
    vi.mocked(listValuationLayers).mockReturnValue(new Promise(() => undefined));
    renderWithIntl(<InventoryWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: "Soy wax" }));
    const receipt = (await screen.findByRole("button", { name: "Record receipt" })).closest("form")!;
    fireEvent.change(within(receipt).getByLabelText("Quantity"), { target: { value: "2" } });
    fireEvent.submit(receipt);
    await screen.findByText("Receipt recorded.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Record receipt" })).toBeEnabled());
    expect(getMaterial).toHaveBeenCalledTimes(2);
  });


  it("follows material query navigation without leaving the previous material actionable", async () => {
    const jar = { ...materialDetail, id: "mat-jar", name: "Jar", stock_uom: "piece" as const };
    const jarRead = deferred<MaterialDetailResponse>();
    vi.mocked(getMaterial).mockImplementation((id) => id === jar.id ? jarRead.promise : Promise.resolve(materialDetail));
    navigationMock.searchParams = new URLSearchParams("material_id=mat-wax");
    const { rerender } = renderWithIntl(<InventoryWorkspace />);
    await screen.findByRole("heading", { name: "Soy wax" });
    navigationMock.searchParams = new URLSearchParams("material_id=mat-jar");
    rerender(<InventoryWorkspace />);
    expect(screen.queryByRole("heading", { name: "Soy wax" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record receipt" })).not.toBeInTheDocument();
    await act(async () => { jarRead.resolve(jar); });
    expect(await screen.findByRole("heading", { name: "Jar" })).toBeInTheDocument();
    const receipt = screen.getByRole("button", { name: "Record receipt" }).closest("form")!;
    fireEvent.change(within(receipt).getByLabelText("Quantity"), { target: { value: "2" } });
    fireEvent.submit(receipt);
    await waitFor(() => expect(createMaterialReceipt).toHaveBeenCalledWith(jar.id, expect.objectContaining({ quantity: 2, uom: "piece" })));
    navigationMock.searchParams = new URLSearchParams("material_id=mat-wax");
    rerender(<InventoryWorkspace />);
    expect(await screen.findByRole("heading", { name: "Soy wax" })).toBeInTheDocument();
  });

  it("synchronizes applied movement filters and their inputs after query-only navigation", async () => {
    navigationMock.searchParams = new URLSearchParams("item_type=material&item_id=mat-wax&order_id=order-1");
    const { rerender } = renderWithIntl(<InventoryWorkspace initialTab="movements" />);
    await waitFor(() => expect(listInventoryMovements).toHaveBeenCalledWith(expect.objectContaining({ itemId: "mat-wax", orderId: "order-1" })));
    navigationMock.searchParams = new URLSearchParams("item_type=finished_good&item_id=candle&order_id=order-2");
    rerender(<InventoryWorkspace initialTab="movements" />);
    await waitFor(() => expect(listInventoryMovements).toHaveBeenLastCalledWith(expect.objectContaining({ itemType: "finished_good", itemId: "candle", orderId: "order-2" })));
    expect(screen.getByLabelText("Item code")).toHaveValue("candle");
    expect(screen.getByLabelText("Item type")).toHaveValue("finished_good");
    navigationMock.searchParams = new URLSearchParams("item_type=material&item_id=mat-wax&order_id=order-1");
    rerender(<InventoryWorkspace initialTab="movements" />);
    await waitFor(() => expect(listInventoryMovements).toHaveBeenLastCalledWith(expect.objectContaining({ itemType: "material", itemId: "mat-wax", orderId: "order-1" })));
    expect(screen.getByLabelText("Item code")).toHaveValue("mat-wax");
  });

});
