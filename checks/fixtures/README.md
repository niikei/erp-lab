These compressed SQLite files were created by the native historical executables. They contain only transactions from this repository.

| File | Git revision | Commands following `erp init ledger.db` |
| --- | --- | --- |
| schema13-exam.db.gz | 3300fde | `erp run ledger.db exam/starter.erp`, then `erp run ledger.db exam/answers/solution.erp` |
| schema17-expense.db.gz | 47123a9 | `erp post ledger.db 2027-01-01 NATIVE expense 31` |

Build the specified revision with `cargo build --locked --bin erp`. Each test opens a private decompressed copy.
