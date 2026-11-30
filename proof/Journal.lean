-- One integer per journal line, debit positive and credit negative.
-- Posting appends all the lines of a validated document.
def net : List Int → Int
  | [] => 0
  | x :: xs => x + net xs

theorem net_append (a b : List Int) : net (a ++ b) = net a + net b := by
  induction a with
  | nil => simp [net]
  | cons x xs ih => simp [net, ih, Int.add_assoc]

theorem posting_preserves_balance (ledger doc : List Int)
    (hLedger : net ledger = 0) (hDoc : net doc = 0) :
    net (ledger ++ doc) = 0 := by
  rw [net_append, hLedger, hDoc]
  decide
