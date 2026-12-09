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

namespace Journal

-- A signed amount is positive on the debit side. One ledger has one currency.
structure Line (Account : Type) where
  account : Account
  amount : Int

def Line.reverse (line : Line A) : Line A :=
  { line with amount := -line.amount }

-- Filtering by account precedes addition; net across all accounts would lose this result.
def balance [DecidableEq A] (account : A) : List (Line A) → Int
  | [] => 0
  | line :: rest =>
    (if line.account = account then line.amount else 0) + balance account rest

theorem balance_append [DecidableEq A] (account : A) (a b : List (Line A)) :
    balance account (a ++ b) = balance account a + balance account b := by
  induction a with
  | nil => simp [balance]
  | cons x xs ih => simp [balance, ih, Int.add_assoc]

theorem balance_reversed [DecidableEq A] (account : A) (doc : List (Line A)) :
    balance account (doc.map Line.reverse) = -balance account doc := by
  induction doc with
  | nil => simp [balance]
  | cons x xs ih =>
    by_cases h : x.account = account <;> simp [balance, Line.reverse, ih, h] <;> omega

-- This holds for *each* account and for every previous posting history.
theorem reversal_restores_account [DecidableEq A] (account : A) (ledger doc : List (Line A)) :
    balance account ((ledger ++ doc) ++ doc.map Line.reverse) = balance account ledger := by
  rw [balance_append, balance_append, balance_reversed]
  omega

-- Signed journal amounts are exact differences of unsigned debit/credit totals.
theorem same_balance_iff_cross_sum (d c d' c' : Nat) :
    (d : Int) - (c : Int) = (d' : Int) - (c' : Int) ↔ d + c' = d' + c := by
  omega

-- Same-customer invoices A and B each start at 10,000 yen. Either can receive the 6,000.
inductive Invoice | a | b deriving DecidableEq

def outstanding (matched : Invoice) (invoice : Invoice) : Int :=
  if invoice = matched then 4000 else 10000

def receivableTotal (matched : Invoice) : Int :=
  outstanding matched .a + outstanding matched .b

theorem matching_lost_in_total :
    receivableTotal .a = receivableTotal .b ∧ outstanding .a .a ≠ outstanding .b .a := by
  decide

theorem no_match_decoder (decode : Int → Invoice) :
    ¬ (∀ i : Invoice, decode (receivableTotal i) = i) := by
  intro h
  have e : Invoice.a = Invoice.b := calc
    Invoice.a = decode (receivableTotal Invoice.a) := (h .a).symm
    _ = decode (receivableTotal Invoice.b) := by rw [matching_lost_in_total.1]
    _ = Invoice.b := h .b
  cases e

-- Uniform cost per unit already issued; moving a unit between stages conserves that cost.
-- The economic interpretation additionally requires sold ≤ finished ≤ started.
theorem stage_cost_conservation (started finished sold unitCost : Int) :
    (started - finished) * unitCost + (finished - sold) * unitCost + sold * unitCost
      = started * unitCost := by
  simp only [Int.sub_mul]
  omega

end Journal

namespace PeriodClose

-- Each valuation posts only the change from the previous carrying amount.
theorem valuation_deltas (original firstClosing secondClosing cash : Int) :
    (firstClosing - original) + (secondClosing - firstClosing) +
      (cash - secondClosing) = cash - original := by omega

-- Accumulated charges may contain rounded amounts. Summing their successive
-- increments restores the final target, including an uneven last installment.
theorem cumulative_charges (a b c : Nat) (hab : a ≤ b) (hbc : b ≤ c) :
    a + (b - a) + (c - b) = c := by omega

theorem terminal_charge (depreciable life : Nat) (hlife : 0 < life) :
    (depreciable * life) / life = depreciable := by
  exact Nat.mul_div_cancel depreciable hlife

end PeriodClose

namespace PeriodClose
-- Liabilities and paid-in capital are in positive presentation signs. Retained
-- earnings have changed by the period profit under the book's assumptions.
theorem cash_bridge (b₀ b₁ other₀ other₁ l₀ l₁ cap₀ cap₁ e₀ e₁ profit : Int)
    (opening : b₀ + other₀ = l₀ + cap₀ + e₀)
    (closing : b₁ + other₁ = l₁ + cap₁ + e₁)
    (retained : e₁ - e₀ = profit) :
    b₁ - b₀ = profit + (l₁-l₀) + (cap₁-cap₀) - (other₁-other₀) := by
  omega
end PeriodClose

namespace PeriodClose

-- A signed balance carried forward to equity replaces all prior revenue and
-- expense balances. It preserves the sum, independently of the current year.
theorem carryforward_balances (permanent priorRevenue priorExpense : Int)
    (balanced : permanent + priorRevenue + priorExpense = 0) :
    permanent + (priorRevenue + priorExpense) = 0 := by omega

-- Recognition of an estimate, its reversal, and recognition of actual cost
-- leave precisely the actual cost over the two periods.
theorem accrual_then_invoice (estimate actual : Int) :
    estimate + (-estimate + actual) = actual := by omega

end PeriodClose

namespace FiscalYear
structure Balances where
  permanent : Int
  retained : Int
  revenue : Int
  expenses : Int
  deriving DecidableEq

def carry (v : Balances) : Balances :=
  ⟨v.permanent, v.retained + v.revenue + v.expenses, 0, 0⟩

theorem carry_idempotent (v : Balances) : carry (carry v) = carry v := by
  simp [carry]

theorem carry_forgets_composition :
    carry ⟨120, 0, -180, 60⟩ = carry ⟨120, 0, -320, 200⟩ := by decide
end FiscalYear

namespace StatementPresentation

def debitPart (x : Int) : Int := if 0 ≤ x then x else 0
def creditPart (x : Int) : Int := if x < 0 then -x else 0

theorem presented_net (x : Int) : debitPart x - creditPart x = x := by
  unfold debitPart creditPart
  split <;> split <;> omega

theorem change_in_net (x y : Int) :
    (debitPart x - debitPart y) - (creditPart x - creditPart y) = x - y := by
  have hx := presented_net x
  have hy := presented_net y
  omega

theorem grouping_changes_gross :
    debitPart (120 + (-100)) ≠ debitPart 120 + debitPart (-100) := by decide

end StatementPresentation

namespace CostDistribution

-- The sum of three fractional remainders can supply at most two whole yen.
theorem remaining_yen_three (a b c w : Nat) (hw : 0 < w)
    (ha : a < w) (hb : b < w) (hc : c < w) :
    (a + b + c) / w < 3 := by
  apply (Nat.div_lt_iff_lt_mul hw).2
  omega

-- For two fractions a/w and b/w, give the remaining yen to the larger
-- fraction. Errors here are absolute errors multiplied by the common w.
theorem rounding_exchange (a b w : Int) (_ : 0 ≤ a) (h : a ≤ b) (_ : b < w) :
    a + (w - b) ≤ (w - a) + b := by omega

end CostDistribution

namespace NegativePosting

-- The first coordinate is the debit transaction figure, the second the credit.
-- A positive erroneous debit x can be cancelled by credit x or by debit −x.
theorem same_net_after_correction (d c x : Int) :
    (d + x) - (c + x) = (d + x - x) - c := by omega

theorem distinct_turnover_after_correction (d c x : Int) (hx : 0 < x) :
    (d + x, c + x) ≠ (d + x - x, c) := by
  intro h
  have hfst := congrArg Prod.fst h
  simp at hfst
  omega

end NegativePosting

namespace SupplierAdvances

-- Invoices, price credits, applications and cash are all measured in one currency.
theorem net_cash_after_advances
    (invoiced credits paid applied refunded settlement payable remaining : Int)
    (ap : payable = invoiced - credits - applied - settlement)
    (lots : remaining = paid - applied - refunded) :
    paid + settlement - refunded = invoiced - credits - payable + remaining := by
  omega

-- Each instruction may fit the current balance, although their sum exceeds it.
theorem second_instruction_exceeds_remainder (available first second : Nat)
    (first_fits : first ≤ available) (conflict : available < first + second) :
    available - first < second := by
  omega

end SupplierAdvances

namespace CashConcentration

-- A positive signed transfer s debits the header bank account.
theorem cash_conserved (plant header s : Int) :
    (plant - s) + (header + s) = plant + header := by omega

theorem one_transfer_residual (plant target s : Int) :
    (plant - s) - target = (plant - target) - s := by omega

-- With a binding cap on a sweep, the plant remains above its target.
theorem capped_sweep_above_target (plant target ceiling : Int)
    (h : ceiling < plant - target) : target < plant - ceiling := by omega

end CashConcentration

namespace Verification

-- One frozen submission. Resubmission creates a new version in the workflow.
inductive Status | submitted | rejected | failed | posted deriving DecidableEq

def approve (requester assigned actor : Nat) (canPost : Bool) (lines : List Int)
    (state : Status × List Int) : Status × List Int :=
  if state.1 = .submitted ∧ actor = assigned ∧ actor ≠ requester then
    if canPost then (.posted, state.2 ++ lines) else (.failed, state.2)
  else state

theorem requester_cannot_approve (requester assigned : Nat) (canPost : Bool)
    (lines : List Int) (state : Status × List Int) :
    approve requester assigned requester canPost lines state = state := by
  simp [approve]

-- Even when posting conditions later change, repeating the decision on the same
-- submission cannot create another journal or turn a recorded failure into a posting.
theorem decision_replay (requester assigned actor : Nat) (first second : Bool)
    (lines : List Int) (state : Status × List Int) :
    approve requester assigned actor second lines
      (approve requester assigned actor first lines state) =
    approve requester assigned actor first lines state := by
  by_cases allowed : state.1 = .submitted ∧ actor = assigned ∧ actor ≠ requester
  · have accepted (b : Bool) :
        approve requester assigned actor b lines state =
          (if b then (.posted, state.2 ++ lines) else (.failed, state.2)) := by
      unfold approve
      rw [ite_eq_left allowed]
    rw [accepted first]
    cases first <;> simp [approve]
  · unfold approve
    rw [ite_eq_right allowed]
    simp [allowed]

theorem approval_preserves_balance (requester assigned actor : Nat) (canPost : Bool)
    (lines : List Int) (state : Status × List Int)
    (hLedger : net state.2 = 0) (hLines : net lines = 0) :
    net (approve requester assigned actor canPost lines state).2 = 0 := by
  by_cases allowed : state.1 = .submitted ∧ actor = assigned ∧ actor ≠ requester
  · unfold approve
    rw [ite_eq_left allowed]
    cases canPost <;> simp [net_append, hLedger, hLines]
  · unfold approve
    rw [ite_eq_right allowed]
    exact hLedger

end Verification

namespace PeriodClose

-- Dates are ordinal days. The ledger supplies the company's closes in date order.
def firstCovering (posting asOf : Nat) (closes : List Nat) : Option Nat :=
  closes.find? (fun c => decide (posting ≤ c ∧ c ≤ asOf))

theorem future_closes_preserve_inquiry (posting asOf : Nat) (history later : List Nat)
    (future : ∀ c ∈ later, asOf < c) :
    firstCovering posting asOf (history ++ later) = firstCovering posting asOf history := by
  unfold firstCovering
  rw [List.find?_append]
  have absent : later.find? (fun c => decide (posting ≤ c ∧ c ≤ asOf)) = none := by
    apply List.find?_eq_none.mpr
    intro c h
    have after := future c h
    simp [Nat.not_le_of_lt after]
  rw [absent, Option.or_none]

end PeriodClose

namespace PoolInterest

-- The exact numerator is JPY times basis points times actual days.
theorem split_interval (balance rate days₁ days₂ : Nat) :
    balance * rate * (days₁ + days₂) =
    balance * rate * days₁ + balance * rate * days₂ := by
  exact Nat.mul_add (balance * rate) days₁ days₂

def roundedJPY (weighted : Nat) : Nat := (weighted + 1825000) / 3650000

-- The rounded statement is within half a yen of its exact amount.
theorem rounding_bound (weighted : Nat) :
    weighted ≤ roundedJPY weighted * 3650000 + 1825000 ∧
    roundedJPY weighted * 3650000 ≤ weighted + 1825000 := by
  unfold roundedJPY
  omega

example : roundedJPY (1460000 + 1460000) = 1 ∧
    roundedJPY 1460000 + roundedJPY 1460000 = 0 := by decide

end PoolInterest

namespace Authorization

def allowed (grants : List (List String × List String)) (company activity : String) : Bool :=
  grants.any fun g => g.1.contains company && g.2.contains activity

-- Projecting both fields independently admits extra pairs.
private def exampleGrants : List (List String × List String) :=
  [(["L001"], ["03"]), (["H001"], ["02"])]

theorem allowed_iff (grants : List (List String × List String)) (company activity : String) :
    allowed grants company activity = true ↔
    ∃ grant ∈ grants, company ∈ grant.1 ∧ activity ∈ grant.2 := by
  simp [allowed]

example :
    (exampleGrants.any fun g => g.1.contains "H001") = true ∧
    (exampleGrants.any fun g => g.2.contains "03") = true ∧
    allowed exampleGrants "H001" "03" = false := by decide

end Authorization

namespace GrirMaintenance

-- Open quantity on one receipt. Cancelled maintenance has already been deducted.
def outstanding (received invoiced maintained : Int) : Int :=
  received - invoiced - maintained

theorem restore_value (price received invoiced maintained extra : Int) :
    price * outstanding received invoiced (maintained + extra) + price * extra =
      price * outstanding received invoiced maintained := by
  unfold outstanding
  rw [show received - invoiced - (maintained + extra) =
      (received - invoiced - maintained) - extra by omega, Int.mul_sub]
  omega

end GrirMaintenance

namespace OpenItemClearing

-- The selected journal lines form one purchase-order item; the rest stay open.
theorem clear_group (selected remaining : List Int) (balanced : net selected = 0) :
    net (selected ++ remaining) = net remaining ∧
    (selected ++ remaining).length = selected.length + remaining.length := by
  simp [net_append, balanced]

theorem zero_amount_does_not_determine_open_count :
    net [-9600, -6400, 6400, 3200, 6400] = net [] ∧
    ([-9600, -6400, 6400, 3200, 6400] : List Int).length ≠ ([] : List Int).length := by decide

end OpenItemClearing

namespace LiquidityForecast

-- A due-date bucket and unapplied credits belong to one company, account and party.
def expectedReceipt (gross credit : Int) : Int := max 0 (gross - credit)

theorem clearing_same_bucket_preserves_receipt (gross credit matched : Int) :
    expectedReceipt (gross - matched) (credit - matched) = expectedReceipt gross credit := by
  unfold expectedReceipt
  congr 1
  omega

-- Bank is a signed asset balance. Pending is the outstanding outgoing amount.
theorem bank_debit_preserves_projected_position (bank pending amount : Int) :
    (bank - amount) - (pending - amount) = bank - pending := by omega

def sendLimit (bank payments reserve : Int) : Int := max 0 (bank - payments - reserve)

theorem within_limit_iff_reserve_remains (bank payments reserve transfer : Int)
    (funded : payments + reserve ≤ bank) :
    transfer ≤ sendLimit bank payments reserve ↔ reserve ≤ bank - payments - transfer := by
  unfold sendLimit
  omega

theorem zero_limit_in_shortfall (bank payments reserve : Int)
    (short : bank < payments + reserve) : sendLimit bank payments reserve = 0 := by
  unfold sendLimit
  omega

end LiquidityForecast

namespace BankClosingBalance

def valueDated (booked future : Int) : Int := booked - future

theorem booking_before_value_date (booked future entry : Int) :
    valueDated (booked + entry) (future + entry) = valueDated booked future := by
  unfold valueDated
  omega

theorem reaching_value_date (booked future entry : Int) :
    valueDated booked (future - entry) = valueDated booked future + entry := by
  unfold valueDated
  omega

end BankClosingBalance

namespace BankCashPosition

def position (bank pending confirmed : Int) : Int := bank + pending - confirmed

theorem posting_confirmed_transfer_preserves_position (bank pending confirmed entry : Int) :
    position bank (pending - entry) (confirmed - entry) = position bank pending confirmed := by
  unfold position
  omega

end BankCashPosition
