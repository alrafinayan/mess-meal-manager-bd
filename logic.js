"use strict";
/*
 * Mess Meal Manager BD — pure logic.
 * No DOM, no storage: every function takes plain data and returns plain data,
 * so the same file runs in the browser (window.MessLogic) and in Node tests.
 *
 * Data model
 *   state = {
 *     members:     [{ id, name, phone }],
 *     meals:       [{ id, memberId, date, breakfast, lunch, dinner, guest }],
 *     bazar:       [{ id, date, buyerId, amount, items }],
 *     sharedCosts: [{ id, date, category, amount, note }],
 *     deposits:    [{ id, memberId, date, amount, note }]
 *   }
 * Dates are "YYYY-MM-DD" strings; a month filter is a "YYYY-MM" string.
 *
 * Money model (standard Bangladesh mess hisab):
 *   meal rate     = total bazar cost / total meals
 *   member balance = deposits - (member meals x meal rate) - equal share of shared costs
 *   Positive balance  -> member gets money back from the mess fund.
 *   Negative balance  -> member still has to pay.
 * Bazar is bought out of the deposit pool, so who physically went to the
 * market is tracked for transparency (bazarPaid) but is not double-counted
 * in the balance.
 */

function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  // Nudge by epsilon so 1.005-style values round the way people expect.
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function isValidDateString(date) {
  if (typeof date !== "string") return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function isValidMonthString(month) {
  if (typeof month !== "string") return false;
  const m = /^(\d{4})-(\d{2})$/.exec(month.trim());
  if (!m) return false;
  const mm = Number(m[2]);
  return mm >= 1 && mm <= 12;
}

function monthOf(date) {
  return isValidDateString(date) ? date.slice(0, 7) : "";
}

/** Entries whose date falls in `month` ("YYYY-MM"). No/invalid month = all. */
function filterByMonth(entries, month) {
  const list = Array.isArray(entries) ? entries : [];
  if (!isValidMonthString(month)) return list.slice();
  return list.filter((e) => e && typeof e.date === "string" && e.date.slice(0, 7) === month);
}

function toCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Total meals in one entry, guest meals included. Half meals (0.5) allowed. */
function mealCount(entry) {
  if (!entry) return 0;
  return round2(
    toCount(entry.breakfast) + toCount(entry.lunch) + toCount(entry.dinner) + toCount(entry.guest)
  );
}

function sumAmounts(entries) {
  return round2((entries || []).reduce((sum, e) => sum + (Number(e && e.amount) || 0), 0));
}

function totalMeals(meals, month) {
  return round2(filterByMonth(meals, month).reduce((sum, e) => sum + mealCount(e), 0));
}

function totalBazar(bazar, month) {
  return sumAmounts(filterByMonth(bazar, month));
}

function totalSharedCosts(sharedCosts, month) {
  return sumAmounts(filterByMonth(sharedCosts, month));
}

function totalDeposits(deposits, month) {
  return sumAmounts(filterByMonth(deposits, month));
}

/** Taka per meal. Zero when nobody ate (avoids dividing by zero). */
function mealRate(bazarTotal, mealsTotal) {
  const meals = Number(mealsTotal);
  if (!Number.isFinite(meals) || meals <= 0) return 0;
  return round2((Number(bazarTotal) || 0) / meals);
}

/** Equal share of shared costs (rent share, gas, wifi, maid, ...). */
function sharedSharePerMember(sharedTotal, memberCount) {
  const count = Number(memberCount);
  if (!Number.isFinite(count) || count <= 0) return 0;
  return round2((Number(sharedTotal) || 0) / count);
}

/**
 * Per-member summary for a month.
 * Returns one row per member (even members with no activity that month):
 * { memberId, name, meals, guestMeals, mealCost, sharedShare, deposit,
 *   bazarPaid, totalCost, balance }
 * balance = deposit - mealCost - sharedShare (positive = gets back).
 */
function memberSummaries(state, month) {
  const s = state || {};
  const members = Array.isArray(s.members) ? s.members : [];
  const meals = filterByMonth(s.meals, month);
  const bazar = filterByMonth(s.bazar, month);
  const deposits = filterByMonth(s.deposits, month);
  const rate = mealRate(sumAmounts(bazar), meals.reduce((sum, e) => sum + mealCount(e), 0));
  const share = sharedSharePerMember(totalSharedCosts(s.sharedCosts, month), members.length);

  return members.map((member) => {
    const ownMeals = meals.filter((e) => e.memberId === member.id);
    const mealsTotal = round2(ownMeals.reduce((sum, e) => sum + mealCount(e), 0));
    const guestMeals = round2(ownMeals.reduce((sum, e) => sum + toCount(e.guest), 0));
    const mealCost = round2(mealsTotal * rate);
    const deposit = sumAmounts(deposits.filter((e) => e.memberId === member.id));
    const bazarPaid = sumAmounts(bazar.filter((e) => e.buyerId === member.id));
    const totalCost = round2(mealCost + share);
    return {
      memberId: member.id,
      name: member.name,
      meals: mealsTotal,
      guestMeals,
      mealCost,
      sharedShare: share,
      deposit,
      bazarPaid,
      totalCost,
      balance: round2(deposit - totalCost),
    };
  });
}

/**
 * Who pays whom to settle up. Debtors (negative balance) pay creditors
 * (positive balance), largest first, so the list stays short.
 * If deposits do not exactly cover costs, the unmatched remainder is the
 * mess fund surplus/deficit and is reported separately by dashboard().
 */
function settlement(summaries) {
  const debtors = (summaries || [])
    .filter((r) => r.balance < -0.004)
    .map((r) => ({ id: r.memberId, name: r.name, amount: round2(-r.balance) }))
    .sort((a, b) => b.amount - a.amount);
  const creditors = (summaries || [])
    .filter((r) => r.balance > 0.004)
    .map((r) => ({ id: r.memberId, name: r.name, amount: round2(r.balance) }))
    .sort((a, b) => b.amount - a.amount);

  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = round2(Math.min(debtors[i].amount, creditors[j].amount));
    if (amount > 0) {
      transfers.push({
        fromId: debtors[i].id,
        fromName: debtors[i].name,
        toId: creditors[j].id,
        toName: creditors[j].name,
        amount,
      });
    }
    debtors[i].amount = round2(debtors[i].amount - amount);
    creditors[j].amount = round2(creditors[j].amount - amount);
    if (debtors[i].amount <= 0.004) i += 1;
    if (creditors[j].amount <= 0.004) j += 1;
  }
  return transfers;
}

/** Everything the dashboard + printable report need for one month. */
function dashboard(state, month) {
  const s = state || {};
  const members = Array.isArray(s.members) ? s.members : [];
  const mealsTotal = totalMeals(s.meals, month);
  const bazarTotal = totalBazar(s.bazar, month);
  const sharedTotal = totalSharedCosts(s.sharedCosts, month);
  const depositsTotal = totalDeposits(s.deposits, month);
  const summaries = memberSummaries(s, month);
  return {
    month: isValidMonthString(month) ? month : "",
    memberCount: members.length,
    totalMeals: mealsTotal,
    totalBazar: bazarTotal,
    mealRate: mealRate(bazarTotal, mealsTotal),
    totalShared: sharedTotal,
    sharedShare: sharedSharePerMember(sharedTotal, members.length),
    totalDeposits: depositsTotal,
    totalCost: round2(bazarTotal + sharedTotal),
    // Positive: money left in the mess fund. Negative: fund is short.
    fundBalance: round2(depositsTotal - bazarTotal - sharedTotal),
    summaries,
    settlement: settlement(summaries),
  };
}

/* ------------------------------ validation ------------------------------ */

function validateMember(member) {
  const errors = [];
  if (!member || typeof member.name !== "string" || member.name.trim().length < 2) {
    errors.push("Member name must be at least 2 characters.");
  }
  if (member && member.phone && !/^[+\d][\d\s-]{5,17}$/.test(String(member.phone).trim())) {
    errors.push("Phone number looks invalid.");
  }
  return errors;
}

function validateMeal(entry, memberIds) {
  const errors = [];
  if (!entry || !isValidDateString(entry.date)) errors.push("Meal date must be a valid YYYY-MM-DD date.");
  if (entry && Array.isArray(memberIds) && !memberIds.includes(entry.memberId)) {
    errors.push("Meal must belong to an existing member.");
  }
  if (entry) {
    for (const field of ["breakfast", "lunch", "dinner", "guest"]) {
      const v = Number(entry[field] ?? 0);
      if (!Number.isFinite(v) || v < 0 || v > 20) {
        errors.push(field + " count must be between 0 and 20.");
      }
    }
    if (mealCount(entry) <= 0) errors.push("Enter at least one meal (breakfast, lunch, dinner or guest).");
  }
  return errors;
}

function validateAmountEntry(entry, label) {
  const errors = [];
  if (!entry || !isValidDateString(entry.date)) {
    errors.push(label + " date must be a valid YYYY-MM-DD date.");
  }
  const amount = Number(entry && entry.amount);
  if (!Number.isFinite(amount) || amount <= 0) errors.push(label + " amount must be greater than 0.");
  if (Number.isFinite(amount) && amount > 10000000) errors.push(label + " amount looks too large.");
  return errors;
}

function validateBazar(entry, memberIds) {
  const errors = validateAmountEntry(entry, "Bazar");
  if (entry && Array.isArray(memberIds) && entry.buyerId && !memberIds.includes(entry.buyerId)) {
    errors.push("Bazar buyer must be an existing member.");
  }
  return errors;
}

function validateSharedCost(entry) {
  const errors = validateAmountEntry(entry, "Shared cost");
  if (!entry || typeof entry.category !== "string" || !entry.category.trim()) {
    errors.push("Shared cost needs a category (rent, gas, wifi, maid, ...).");
  }
  return errors;
}

function validateDeposit(entry, memberIds) {
  const errors = validateAmountEntry(entry, "Deposit");
  if (entry && Array.isArray(memberIds) && !memberIds.includes(entry.memberId)) {
    errors.push("Deposit must belong to an existing member.");
  }
  return errors;
}

/**
 * Check an imported object has the expected shape. Returns
 * { ok, errors, state } where state is a cleaned copy (unknown fields dropped,
 * numbers coerced) that is safe to save when ok is true.
 */
function validateState(raw) {
  const errors = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, errors: ["Imported file is not a mess data object."], state: null };
  }
  const keys = ["members", "meals", "bazar", "sharedCosts", "deposits"];
  for (const key of keys) {
    if (raw[key] !== undefined && !Array.isArray(raw[key])) {
      errors.push('"' + key + '" must be a list.');
    }
  }
  if (errors.length) return { ok: false, errors, state: null };

  const clean = {
    members: (raw.members || []).map((m) => ({
      id: String(m.id || ""),
      name: String(m.name || "").trim(),
      phone: String(m.phone || "").trim(),
    })),
    meals: (raw.meals || []).map((e) => ({
      id: String(e.id || ""),
      memberId: String(e.memberId || ""),
      date: String(e.date || ""),
      breakfast: toCount(e.breakfast),
      lunch: toCount(e.lunch),
      dinner: toCount(e.dinner),
      guest: toCount(e.guest),
    })),
    bazar: (raw.bazar || []).map((e) => ({
      id: String(e.id || ""),
      date: String(e.date || ""),
      buyerId: String(e.buyerId || ""),
      amount: round2(e.amount),
      items: String(e.items || "").trim(),
    })),
    sharedCosts: (raw.sharedCosts || []).map((e) => ({
      id: String(e.id || ""),
      date: String(e.date || ""),
      category: String(e.category || "").trim(),
      amount: round2(e.amount),
      note: String(e.note || "").trim(),
    })),
    deposits: (raw.deposits || []).map((e) => ({
      id: String(e.id || ""),
      memberId: String(e.memberId || ""),
      date: String(e.date || ""),
      amount: round2(e.amount),
      note: String(e.note || "").trim(),
    })),
  };

  const ids = new Set();
  for (const m of clean.members) {
    if (!m.id) errors.push("A member is missing an id.");
    if (ids.has(m.id)) errors.push("Duplicate member id: " + m.id);
    ids.add(m.id);
    errors.push(...validateMember(m));
  }
  const memberIds = clean.members.map((m) => m.id);
  clean.meals.forEach((e) => errors.push(...validateMeal(e, memberIds)));
  clean.bazar.forEach((e) => errors.push(...validateBazar(e, memberIds)));
  clean.sharedCosts.forEach((e) => errors.push(...validateSharedCost(e)));
  clean.deposits.forEach((e) => errors.push(...validateDeposit(e, memberIds)));

  return { ok: errors.length === 0, errors, state: errors.length === 0 ? clean : null };
}

/* ------------------------------- helpers -------------------------------- */

/** Case-insensitive substring search across the given fields of each entry. */
function searchEntries(entries, query, fields) {
  const list = Array.isArray(entries) ? entries : [];
  const q = String(query || "").trim().toLowerCase();
  if (!q) return list.slice();
  return list.filter((e) =>
    (fields || []).some((f) => String((e && e[f]) ?? "").toLowerCase().includes(q))
  );
}

/** 1234.5 -> "৳ 1,234.50" (en-IN grouping, as used in Bangladesh). */
function formatTaka(value) {
  const n = round2(value);
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return sign + "৳ " + abs;
}

function formatNumber(value) {
  const n = round2(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, "");
}

const api = {
  round2,
  isValidDateString,
  isValidMonthString,
  monthOf,
  filterByMonth,
  mealCount,
  totalMeals,
  totalBazar,
  totalSharedCosts,
  totalDeposits,
  mealRate,
  sharedSharePerMember,
  memberSummaries,
  settlement,
  dashboard,
  validateMember,
  validateMeal,
  validateBazar,
  validateSharedCost,
  validateDeposit,
  validateState,
  searchEntries,
  formatTaka,
  formatNumber,
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = api;
}
if (typeof window !== "undefined") {
  window.MessLogic = api;
}
