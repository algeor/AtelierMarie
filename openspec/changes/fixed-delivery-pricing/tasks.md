## Implementation
- [x] 1. Implement backend fixed rates, authoritative checkout pricing and compatible delivery previews.
- [x] 2. Implement immediate frontend pricing, destination invalidation, mock parity and bilingual copy.
- [x] 3. Update OpenSpec/API documentation and add pricing, checkout and payment regressions.

## Validation
- [x] 4. Run affected tests and inspect English/Bulgarian desktop and 320px checkout.
- [x] 5. Complete backend and frontend full-suite validation with at most four workers.

Full suites were executed with all process exits captured. They are not fully green: unrelated session/auth/admin/FAQ failures remain in the shared workspace. See validation.md for results and the successful pricing regression reruns.
