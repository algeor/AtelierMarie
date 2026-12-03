"""Customer erasure against migrated disposable Postgres and temporary analytics."""

import json
import uuid
from datetime import UTC, datetime

import pytest

from app.config import get_settings
from app.constants import GDPR_ERASED_EMAIL
from app.database import SessionRevokedError, lock_session_for_write
from app.models.admin import ErasureRequest
from app.services import analytics_service, gdpr_service


@pytest.fixture()
def subject(db, monkeypatch, tmp_path):
    settings = get_settings()
    for name, value in {
        "analytics_data_dir": str(tmp_path),
        "analytics_events_jsonl_path": str(tmp_path / "events.jsonl"),
        "analytics_duckdb_path": str(tmp_path / "analytics.duckdb"),
        "analytics_enabled": True,
    }.items():
        monkeypatch.setattr(settings, name, value)
    db.execute(
        "INSERT INTO users(id,google_id,email,name) VALUES "
        "('customer','google-customer','target@example.com','Target'),"
        "('other','google-other','other@example.com','Other')"
    )
    db.execute(
        "INSERT INTO sessions(id,user_id,expires_at) VALUES "
        "('customer-session','customer',CURRENT_TIMESTAMP+INTERVAL '1 day'),"
        "('other-session','other',CURRENT_TIMESTAMP+INTERVAL '1 day')"
    )
    db.execute(
        "INSERT INTO products(id,name_en,price_cents,stock) VALUES ('candle','Candle',1000,5)"
    )
    profile = {
        "customer_type": "individual",
        "legal_name": "Target",
        "billing_address": "Test",
        "billing_country": "BG",
        "invoice_email": "target@example.com",
    }
    snapshot = {"currency": "EUR", "invoice_profile": profile, "items": [{"quantity": 1}]}
    db.execute(
        "INSERT INTO orders(id,session_id,user_id,status,total_cents,customer_email,"
        "customer_name,delivery_details,notes,payment_method,payment_status,"
        "invoice_profile_json,accounting_snapshot_json,payment_return_token) "
        "VALUES ('customer-order','historic-session','customer','delivered',1000,"
        "'target@example.com','Target',%s,'private note','card','paid',%s,%s,'return-token')",
        (
            json.dumps({"phone": "123456789", "address": "Test"}),
            json.dumps(profile),
            json.dumps(snapshot),
        ),
    )
    db.execute(
        "INSERT INTO orders(id,session_id,user_id,status,total_cents,customer_email,"
        "payment_method,payment_status) VALUES ('other-order','other-session','other',"
        "'delivered',1000,'other@example.com','card','paid')"
    )
    db.execute(
        "INSERT INTO order_items(order_id,product_id,product_name,price_cents,quantity) "
        "VALUES ('customer-order','candle','Candle',1000,1)"
    )
    db.execute(
        "INSERT INTO comments(id,product_id,session_id,user_id,display_name,body) VALUES "
        "('comment','candle','customer-session','customer','Target','Private'),"
        "('historic-comment','candle','historic-session',NULL,'Target','Private'),"
        "('other-comment','candle','other-session','other','Other','Keep')"
    )
    db.execute(
        "INSERT INTO order_emails(order_id,event,recipient,status,reason) VALUES "
        "('customer-order','placed','target@example.com','sent','message-id'),"
        "('customer-order','admin_new_order','admin@example.com','sent','admin-message'),"
        "('customer-order','delivered','target@example.com','queued','private error')"
    )
    db.execute(
        "INSERT INTO contact_messages(name,email,message,ip_address) VALUES "
        "('Target','TARGET@example.com','Private','shared-ip'),"
        "('Other','other@example.com','Keep','shared-ip')"
    )
    db.execute(
        "INSERT INTO suppressed_emails(email,reason) VALUES ('target@example.com','fbl_complaint')"
    )
    db.execute(
        "INSERT INTO cart_items(session_id,product_id,quantity) "
        "VALUES ('customer-session','candle',1)"
    )
    db.execute("INSERT INTO user_saved_products(user_id,product_id) VALUES ('customer','candle')")
    db.execute(
        "INSERT INTO analytics_consents(session_id,analytics,consent_version) VALUES "
        "('customer-session',1,'test')"
    )
    db.execute(
        "INSERT INTO reactions(session_id,product_id,reaction_type) VALUES "
        "('historic-session','candle','heart')"
    )
    db.execute(
        "INSERT INTO reaction_toggle_log(session_id,product_id) "
        "VALUES ('historic-session','candle')"
    )
    db.execute(
        "INSERT INTO payment_rate_limit_events(action,scope,key) VALUES "
        "('checkout','session','historic-session'),('checkout','ip','shared-ip')"
    )
    db.execute(
        "INSERT INTO payments(id,order_id,provider,amount_cents,provider_details) VALUES "
        "('payment','customer-order','stripe',1000,%s)",
        (json.dumps({"checkout_url": "secret"}),),
    )
    db.execute(
        "INSERT INTO order_courier_events(order_id,courier,action,status,response_json) VALUES "
        "('customer-order','econt','status','ok',%s)",
        (
            json.dumps(
                {
                    "receiverClient": {"name": "Target", "phone": "123"},
                    "cdPaidAmount": 10,
                    "cdPaidTime": "2026-01-01",
                }
            ),
        ),
    )
    db.commit()
    analytics_service.initialize_storage()
    now = datetime.now(UTC).isoformat()
    for order, session in [
        ("customer-order", "historic-session"),
        ("other-order", "other-session"),
    ]:
        event = {
            "event_id": "purchase-" + order,
            "session_id": session,
            "user_id": None,
            "event_type": "purchase_confirmed",
            "occurred_at": now,
            "received_at": now,
            "locale": "en",
            "page_path": "/en/orders/" + order,
            "properties": {},
            "order_id": None,
            "product_id": None,
            "value_cents": 1000,
            "currency": "EUR",
            "payment_method": "card",
            "delivery_method": "door",
            "delivery_courier": "econt",
        }
        analytics_service._append_jsonl(event)
        analytics_service._insert_duckdb(event)
    return ErasureRequest(mode="execute", operation_id=uuid.uuid4(), email="target@example.com")


def test_preview_counts_and_no_mutation(db, subject):
    preview = subject.model_copy(update={"mode": "preview"})
    result = gdpr_service.erase_data_subject(preview)
    assert result.status == "preview" and not result.conflicts
    assert result.counts["orders"].matched == 1
    assert result.counts["comments"].matched == 2
    assert result.counts["analytics_events"].matched == 1
    assert (
        db.execute("SELECT customer_email FROM orders WHERE id='customer-order'").fetchone()[
            "customer_email"
        ]
        == "target@example.com"
    )
    assert db.execute("SELECT COUNT(*) AS n FROM gdpr_erasure_operations").fetchone()["n"] == 0


def test_erasure_preserves_finance_and_other_people(db, subject):
    before = db.execute(
        "SELECT invoice_profile_json,accounting_snapshot_json,total_cents "
        "FROM orders WHERE id='customer-order'"
    ).fetchone()
    result = gdpr_service.erase_data_subject(subject)
    assert result.status == "review_required" and result.analytics_complete
    order = db.execute("SELECT * FROM orders WHERE id='customer-order'").fetchone()
    assert all(order[k] == before[k] for k in before)
    assert order["customer_email"] == GDPR_ERASED_EMAIL
    assert order["customer_name"] is None and order["delivery_details"] is None
    assert order["user_id"] is None and order["payment_return_token"] is None
    assert db.execute("SELECT COUNT(*) AS n FROM order_items").fetchone()["n"] == 1
    assert db.execute("SELECT display_name FROM comments").fetchone()["display_name"] == "Other"
    assert (
        db.execute("SELECT email FROM contact_messages").fetchone()["email"] == "other@example.com"
    )
    assert (
        db.execute("SELECT email FROM suppressed_emails").fetchone()["email"]
        == "target@example.com"
    )
    assert (
        db.execute("SELECT recipient FROM order_emails WHERE event='admin_new_order'").fetchone()[
            "recipient"
        ]
        == "admin@example.com"
    )
    assert db.execute("SELECT key FROM payment_rate_limit_events").fetchone()["key"] == "shared-ip"
    payload = json.loads(
        db.execute("SELECT response_json FROM order_courier_events").fetchone()["response_json"]
    )
    assert payload == {"cdPaidAmount": 10, "cdPaidTime": "2026-01-01"}
    assert result.counts["analytics_events"].deleted == 1
    source = get_settings().analytics_events_jsonl_path
    assert "customer-order" not in open(source).read()
    assert (
        analytics_service.subject_event_counts(
            session_ids=[], user_ids=[], order_ids=["customer-order"]
        )["logical"]
        == 0
    )


def test_repeat_has_no_new_local_mutation(db, subject):
    gdpr_service.erase_data_subject(subject)
    before = db.execute("SELECT updated_at FROM orders WHERE id='customer-order'").fetchone()
    result = gdpr_service.erase_data_subject(subject)
    assert result.repeated and result.analytics_complete
    assert (
        db.execute("SELECT updated_at FROM orders WHERE id='customer-order'").fetchone() == before
    )
    assert db.execute("SELECT COUNT(*) AS n FROM gdpr_erasure_operations").fetchone()["n"] == 1


def test_conflicting_idempotency_key_is_rejected(db, subject):
    gdpr_service.erase_data_subject(subject)
    with pytest.raises(gdpr_service.ErasureConflictError) as exc:
        gdpr_service.erase_data_subject(subject.model_copy(update={"email": "other@example.com"}))
    assert "operation_id_request_mismatch" in exc.value.result.conflicts


@pytest.mark.parametrize(
    "conflict",
    [
        "shared_session",
        "email_user",
        "active_order",
        "active_return",
        "active_refund",
        "mail_claim",
        "contact_claim",
        "admin",
    ],
)
def test_unsafe_scope_is_rejected_without_changes(db, subject, conflict):
    request = subject
    if conflict == "shared_session":
        db.execute("UPDATE orders SET session_id='historic-session' WHERE id='other-order'")
    elif conflict == "email_user":
        request = subject.model_copy(update={"user_id": "other"})
    elif conflict == "active_order":
        db.execute("UPDATE orders SET status='shipped' WHERE id='customer-order'")
    elif conflict == "active_return":
        db.execute(
            "INSERT INTO order_returns(id,order_id,reason) VALUES "
            "('return','customer-order','customer_return')"
        )
    elif conflict == "active_refund":
        db.execute(
            "INSERT INTO payment_refunds(id,order_id,provider,amount_cents) VALUES "
            "('refund','customer-order','stripe',100)"
        )
    elif conflict == "mail_claim":
        db.execute(
            "INSERT INTO order_email_send_claims(order_id,event,status) VALUES "
            "('customer-order','delivered','in_flight')"
        )
    elif conflict == "contact_claim":
        db.execute(
            "UPDATE contact_messages SET email_status='in_flight' WHERE email='TARGET@example.com'"
        )
    elif conflict == "admin":
        db.execute("UPDATE users SET is_admin=1 WHERE id='customer'")
    db.commit()
    preview = gdpr_service.erase_data_subject(request.model_copy(update={"mode": "preview"}))
    assert preview.conflicts
    assert preview.counts["orders"].blocked == (2 if conflict == "email_user" else 1)
    with pytest.raises(gdpr_service.ErasureConflictError):
        gdpr_service.erase_data_subject(request)
    assert (
        db.execute("SELECT customer_email FROM orders WHERE id='customer-order'").fetchone()[
            "customer_email"
        ]
        == "target@example.com"
    )
    assert db.execute("SELECT COUNT(*) AS n FROM gdpr_erasure_operations").fetchone()["n"] == 0


def test_local_failure_rolls_back_everything(db, subject, monkeypatch):
    real = gdpr_service._erase_local

    def fail(*args):
        real(*args)
        raise RuntimeError("injected mutation failure")

    monkeypatch.setattr(gdpr_service, "_erase_local", fail)
    with pytest.raises(RuntimeError):
        gdpr_service.erase_data_subject(subject)
    assert db.execute("SELECT COUNT(*) AS n FROM comments").fetchone()["n"] == 3
    assert db.execute("SELECT name FROM users WHERE id='customer'").fetchone()["name"] == "Target"
    assert db.execute("SELECT COUNT(*) AS n FROM gdpr_erasure_operations").fetchone()["n"] == 0


def test_analytics_failure_is_durable_and_retryable(db, subject, monkeypatch):
    real = analytics_service.delete_subject_events

    def fail(**kwargs):
        raise OSError("injected analytics failure")

    monkeypatch.setattr(analytics_service, "delete_subject_events", fail)
    result = gdpr_service.erase_data_subject(subject)
    assert result.status == "retry_required" and not result.analytics_complete
    assert (
        db.execute("SELECT customer_email FROM orders WHERE id='customer-order'").fetchone()[
            "customer_email"
        ]
        == GDPR_ERASED_EMAIL
    )
    monkeypatch.setattr(analytics_service, "delete_subject_events", real)
    assert gdpr_service.retry_pending_erasures() == 1
    assert gdpr_service.erase_data_subject(subject).analytics_complete


def test_erased_historical_session_cannot_write_again(db, subject):
    gdpr_service.erase_data_subject(subject)
    with pytest.raises(SessionRevokedError):
        lock_session_for_write(db, "historic-session")
    db.rollback()


def test_unknown_subject_is_zero_and_repeatable(db, subject):
    request = ErasureRequest(mode="execute", operation_id=uuid.uuid4(), email="missing@example.com")
    result = gdpr_service.erase_data_subject(request)
    assert result.status == "complete" and all(c.matched == 0 for c in result.counts.values())
    assert gdpr_service.erase_data_subject(request).repeated


async def test_admin_endpoint_preview_execute_and_retry(admin_client, db, subject):
    preview = await admin_client.post(
        "/v1/admin/gdpr/erasure",
        json=subject.model_copy(update={"mode": "preview"}).model_dump(mode="json"),
    )
    assert preview.status_code == 200 and preview.json()["status"] == "preview"
    assert preview.headers["cache-control"] == "no-store"
    execution = await admin_client.post(
        "/v1/admin/gdpr/erasure", json=subject.model_dump(mode="json")
    )
    assert execution.status_code == 200 and execution.json()["status"] == "review_required"
    assert execution.json()["counts"]["orders"]["changed"] == 1
    repeated = await admin_client.post(
        "/v1/admin/gdpr/erasure", json=subject.model_dump(mode="json")
    )
    assert repeated.status_code == 200 and repeated.json()["repeated"]


async def test_admin_endpoint_auth_and_input_validation(client, admin_client, db, subject):
    unauthorized = await client.post("/v1/admin/gdpr/erasure", json=subject.model_dump(mode="json"))
    assert unauthorized.status_code == 401
    for body in [
        {"session_ids": ["customer-session"]},
        {"mode": "execute", "email": "target@example.com"},
        {"email": "target@example.com", "erase_everyone": True},
    ]:
        invalid = await admin_client.post("/v1/admin/gdpr/erasure", json=body)
        assert invalid.status_code == 422
    assert (
        db.execute("SELECT customer_email FROM orders WHERE id='customer-order'").fetchone()[
            "customer_email"
        ]
        == "target@example.com"
    )


async def test_endpoint_reports_blocked_counts(admin_client, db, subject):
    db.execute("UPDATE orders SET status='shipped' WHERE id='customer-order'")
    db.commit()
    response = await admin_client.post(
        "/v1/admin/gdpr/erasure", json=subject.model_dump(mode="json")
    )
    assert response.status_code == 409
    assert response.json()["error"]["details"]["counts"]["orders"]["blocked"] == 1


async def test_endpoint_reports_pending_analytics(admin_client, subject, monkeypatch):
    def fail(**kwargs):
        raise OSError("injected")

    monkeypatch.setattr(analytics_service, "delete_subject_events", fail)
    response = await admin_client.post(
        "/v1/admin/gdpr/erasure", json=subject.model_dump(mode="json")
    )
    assert response.status_code == 202
    assert response.json()["status"] == "retry_required"
    assert response.json()["counts"]["analytics_events"]["pending"] == 1


def test_two_users_have_distinct_placeholders(db, subject):
    gdpr_service.erase_data_subject(subject)
    gdpr_service.erase_data_subject(
        ErasureRequest(mode="execute", operation_id=uuid.uuid4(), user_id="other")
    )
    rows = db.execute("SELECT email,google_id FROM users ORDER BY id").fetchall()
    assert len({r["email"] for r in rows}) == len({r["google_id"] for r in rows}) == 2


def test_existing_financial_children_and_snapshots_survive(db, subject):
    db.execute(
        "INSERT INTO order_returns(id,order_id,reason,status,notes) VALUES "
        "('return','customer-order','customer_return','closed','retained claim evidence')"
    )
    db.execute(
        "INSERT INTO payment_refunds(id,order_id,payment_id,provider,amount_cents,status) "
        "VALUES ('refund','customer-order','payment','stripe',100,'succeeded')"
    )
    db.execute(
        "INSERT INTO accounting_documents(id,document_type,order_id,issue_date) VALUES "
        "('invoice','invoice','customer-order',CURRENT_DATE)"
    )
    db.execute(
        "INSERT INTO accounting_documents "
        "(id,document_type,refund_id,original_document_id,issue_date) "
        "VALUES ('credit','credit_note','refund','invoice',CURRENT_DATE)"
    )
    db.execute(
        "INSERT INTO finance_audit_events(id,action,target_type,target_id,before_json) VALUES "
        "('audit','order_review','order','customer-order',%s)",
        (json.dumps({"customer_email": "target@example.com"}),),
    )
    db.commit()
    result = gdpr_service.erase_data_subject(subject)
    assert result.counts["accounting_documents"].retained == 2
    assert result.counts["payment_refunds"].retained == 1
    assert (
        db.execute(
            "SELECT original_document_id FROM accounting_documents WHERE id='credit'"
        ).fetchone()["original_document_id"]
        == "invoice"
    )
    assert (
        json.loads(
            db.execute("SELECT before_json FROM finance_audit_events").fetchone()["before_json"]
        )["customer_email"]
        == "target@example.com"
    )
    assert result.status == "review_required"


def test_saved_preferences_cannot_resurrect(db, subject):
    from app.services.saved_products_service import save_product

    gdpr_service.erase_data_subject(subject)
    with pytest.raises(SessionRevokedError):
        save_product(db, user_id="customer", product_id="candle")
    db.rollback()


def test_in_flight_mail_blocks_erasure_and_future_mail_is_stopped(db, subject, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event

    from app.services import email_service

    started, release = Event(), Event()

    class Provider:
        calls = 0

        def send(self, **kwargs):
            self.calls += 1
            started.set()
            assert release.wait(10)
            return "message-after-wait"

    provider = Provider()
    db.execute("DELETE FROM suppressed_emails WHERE email='target@example.com'")
    db.commit()
    monkeypatch.setattr(email_service, "render_template", lambda *args, **kwargs: ("Test", "Body"))
    row_id = db.execute("SELECT id FROM order_emails WHERE event='delivered'").fetchone()["id"]
    with ThreadPoolExecutor(max_workers=1) as pool:
        sender = pool.submit(
            email_service._process_outbox_row, row_id, provider=provider, settings=get_settings()
        )
        try:
            assert started.wait(10)
            with pytest.raises(gdpr_service.ErasureConflictError) as exc:
                gdpr_service.erase_data_subject(subject)
            assert "notification_in_flight" in exc.value.result.conflicts
        finally:
            release.set()
        sender.result(timeout=10)
    gdpr_service.erase_data_subject(subject)
    row = db.execute(
        "INSERT INTO order_emails(order_id,event,recipient,status) VALUES "
        "('customer-order','admin_after_erasure','admin@example.com','queued') RETURNING id"
    ).fetchone()
    db.commit()
    email_service._process_outbox_row(row["id"], provider=provider, settings=get_settings())
    assert provider.calls == 1
    assert (
        db.execute("SELECT status FROM order_emails WHERE id=%s", (row["id"],)).fetchone()["status"]
        == "skipped_suppressed"
    )


def test_historical_writer_serializes_with_erasure(db, subject, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event

    from app.database import get_db

    started, release, erasing = Event(), Event(), Event()
    real_lock = gdpr_service._lock_scope

    def lock(*args):
        erasing.set()
        return real_lock(*args)

    monkeypatch.setattr(gdpr_service, "_lock_scope", lock)

    def write():
        with get_db() as conn:
            lock_session_for_write(conn, "historic-session")
            started.set()
            assert release.wait(10)
            conn.execute(
                "INSERT INTO comments(id,product_id,session_id,display_name,body) "
                "VALUES ('concurrent','candle','historic-session','Target','Private')"
            )

    with ThreadPoolExecutor(max_workers=2) as pool:
        writer = pool.submit(write)
        assert started.wait(10)
        erasure = pool.submit(gdpr_service.erase_data_subject, subject)
        try:
            assert erasing.wait(10)
            assert not erasure.done()
        finally:
            release.set()
        writer.result(timeout=10)
        result = erasure.result(timeout=10)
    assert result.counts["comments"].deleted == 3
    assert (
        db.execute("SELECT COUNT(*) AS n FROM comments WHERE id='concurrent'").fetchone()["n"] == 0
    )


def test_cleanup_families_continue_after_failure(db, subject, monkeypatch):
    from app import main

    called = []

    def fail():
        raise RuntimeError("injected")

    monkeypatch.setattr(main, "retry_pending_erasures", fail)
    monkeypatch.setattr(main, "cleanup_expired_sessions", lambda: called.append("sessions") or 0)
    monkeypatch.setattr(
        main, "cleanup_old_contact_messages", lambda *a: called.append("contact") or 0
    )
    monkeypatch.setattr(main, "cleanup_expired_events", lambda *a: called.append("analytics") or 0)
    monkeypatch.setattr(main, "cleanup_payment_rate_limits", lambda: called.append("limits") or 0)
    assert main.cleanup_runtime_records() == 0
    assert called == ["sessions", "contact", "analytics", "limits"]


def test_analytics_retention_runs_when_ingestion_disabled(db, subject, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "analytics_enabled", False)
    path = __import__("pathlib").Path(settings.analytics_events_jsonl_path)
    rows = [json.loads(line) for line in path.read_text().splitlines()]
    rows[0]["occurred_at"] = "2020-01-01T00:00:00+00:00"
    path.write_text("".join(json.dumps(row) + "\n" for row in rows))
    with analytics_service._duckdb_connect(settings.analytics_duckdb_path) as conn:
        conn.execute(
            "UPDATE analytics_events SET occurred_at='2020-01-01' "
            "WHERE event_id='purchase-customer-order'"
        )
    assert analytics_service.cleanup_expired_events(395) == 1
    assert (
        analytics_service.subject_event_counts(
            session_ids=[], user_ids=[], order_ids=["customer-order"]
        )["logical"]
        == 0
    )


def test_disabled_cleanup_never_removes_financial_or_suppression_records(db, subject):
    from app import main

    db.execute("UPDATE orders SET created_at='2000-01-01' WHERE id='customer-order'")
    db.execute("UPDATE suppressed_emails SET suppressed_at='2000-01-01'")
    db.commit()
    main.cleanup_runtime_records()
    assert db.execute("SELECT COUNT(*) AS n FROM orders").fetchone()["n"] == 2
    assert db.execute("SELECT COUNT(*) AS n FROM suppressed_emails").fetchone()["n"] == 1


def test_local_commit_failure_rolls_back(db, subject, monkeypatch):
    import psycopg

    real_commit = psycopg.Connection.commit
    failed = False

    def commit(conn):
        nonlocal failed
        if not failed and conn.info.transaction_status == psycopg.pq.TransactionStatus.INTRANS:
            row = conn.execute(
                "SELECT 1 FROM gdpr_erasure_operations WHERE id=%s", (str(subject.operation_id),)
            ).fetchone()
            if row:
                failed = True
                raise psycopg.OperationalError("injected commit failure")
        return real_commit(conn)

    monkeypatch.setattr(psycopg.Connection, "commit", commit)
    with pytest.raises(psycopg.OperationalError):
        gdpr_service.erase_data_subject(subject)
    assert failed
    assert (
        db.execute("SELECT customer_email FROM orders WHERE id='customer-order'").fetchone()[
            "customer_email"
        ]
        == "target@example.com"
    )
    assert db.execute("SELECT COUNT(*) AS n FROM gdpr_erasure_operations").fetchone()["n"] == 0


def test_files_erased_but_receipt_commit_lost_is_retryable(db, subject, monkeypatch):
    import psycopg

    real_commit = psycopg.Connection.commit
    failed = False

    def commit(conn):
        nonlocal failed
        if not failed and conn.info.transaction_status == psycopg.pq.TransactionStatus.INTRANS:
            row = conn.execute(
                "SELECT 1 FROM gdpr_erasure_operations WHERE id=%s AND analytics_complete=true",
                (str(subject.operation_id),),
            ).fetchone()
            if row:
                failed = True
                raise psycopg.OperationalError("injected receipt failure")
        return real_commit(conn)

    monkeypatch.setattr(psycopg.Connection, "commit", commit)
    with pytest.raises(psycopg.OperationalError):
        gdpr_service.erase_data_subject(subject)
    assert failed
    row = db.execute("SELECT analytics_complete FROM gdpr_erasure_operations").fetchone()
    assert not row["analytics_complete"]
    assert (
        analytics_service.subject_event_counts(
            session_ids=[], user_ids=[], order_ids=["customer-order"]
        )["logical"]
        == 0
    )
    result = gdpr_service.erase_data_subject(subject)
    assert result.repeated and result.analytics_complete
    assert result.counts["analytics_events"].deleted == 1


def test_duplicate_analytics_copies_count_once_logically(db, subject):
    from pathlib import Path

    event = json.loads(Path(get_settings().analytics_events_jsonl_path).read_text().splitlines()[0])
    analytics_service._append_jsonl(event)
    result = gdpr_service.erase_data_subject(subject)
    assert result.counts["analytics_events"].deleted == 1
    assert result.counts["analytics_jsonl"].deleted == 2
    assert result.counts["analytics_duckdb"].deleted == 1


def test_unrelated_invoice_recipient_is_flagged_not_erased(db, subject):
    request = ErasureRequest(mode="execute", operation_id=uuid.uuid4(), email="billing@example.com")
    profile = {"invoice_email": "billing@example.com"}
    db.execute(
        "UPDATE orders SET invoice_profile_json=%s WHERE id='other-order'", (json.dumps(profile),)
    )
    db.commit()
    preview = gdpr_service.erase_data_subject(request.model_copy(update={"mode": "preview"}))
    assert preview.counts["billing_contact_candidates"].matched == 1
    assert "billing_contact_requires_identity_review" in preview.conflicts
    with pytest.raises(gdpr_service.ErasureConflictError):
        gdpr_service.erase_data_subject(request)
    assert (
        db.execute("SELECT customer_email FROM orders WHERE id='other-order'").fetchone()[
            "customer_email"
        ]
        == "other@example.com"
    )


def test_user_id_primary_resolves_email_and_history(db, subject):
    request = ErasureRequest(mode="execute", operation_id=uuid.uuid4(), user_id="customer")
    result = gdpr_service.erase_data_subject(request)
    assert result.counts["orders"].changed == 1 and result.counts["comments"].deleted == 2


def test_unlinked_supporting_session_does_not_expand_scope(db, subject):
    request = subject.model_copy(update={"session_ids": ["other-session"]})
    preview = gdpr_service.erase_data_subject(request.model_copy(update={"mode": "preview"}))
    assert "supporting_session_not_attributable" in preview.conflicts
    assert preview.counts["orders"].matched == 1
    with pytest.raises(gdpr_service.ErasureConflictError):
        gdpr_service.erase_data_subject(request)
