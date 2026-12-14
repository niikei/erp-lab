-- Teaching projections for a single company, leading ledger and JPY.
-- Synthetic keys retain a link to their ERP Lab document via LAB_ID.
CREATE TEMP VIEW IF NOT EXISTS BKPF AS SELECT
 (SELECT code FROM company WHERE singleton=1) AS BUKRS, substr(d.day,1,4) AS GJAHR, printf('%010d',d.seq) AS BELNR,
 replace(d.day,'-','') AS BUDAT, replace(coalesce(v.doc_date,d.day),'-','') AS BLDAT,
 coalesce(v.reference,d.id) AS XBLNR, d.id AS LAB_ID
 FROM documents d LEFT JOIN vouchers v ON v.doc=d.id
 WHERE EXISTS(SELECT 1 FROM lines l WHERE l.doc=d.id);
CREATE TEMP VIEW IF NOT EXISTS ACDOCA AS SELECT
 '0L' AS RLDNR, h.BUKRS AS RBUKRS,h.GJAHR,h.BELNR,printf('%06d',l.ordinal) AS DOCLN,
 h.BUDAT,l.account AS RACCT,'JPY' AS RHCUR,l.amount AS HSL,l.doc AS LAB_ID,
 c.center AS RCNTR,
 CASE WHEN c.center <> sender.center THEN sender.center END AS SCNTR
 FROM lines l JOIN BKPF h ON h.LAB_ID=l.doc
 LEFT JOIN center_assignments c ON (c.doc,c.ordinal)=(l.doc,l.ordinal)
 -- A reversal keeps the original allocation context on its receiver lines.
 LEFT JOIN reversals v ON v.doc=l.doc
 LEFT JOIN center_distributions allocation ON allocation.doc=coalesce(v.original,l.doc)
 LEFT JOIN center_assignments sender
   ON (sender.doc,sender.ordinal)=(allocation.source_doc,allocation.source_line);
