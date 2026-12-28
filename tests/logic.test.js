"use strict";
/* Node tests, no dependencies:  node tests/logic.test.js */
const assert = require("node:assert/strict");
const L = require("../logic.js");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log("ok - " + name);
}

function sampleState() {
  return {
    members: [
      { id: "m1", name: "Arif", phone: "01700000001" },
      { id: "m2", name: "Tanvir", phone: "" },
      { id: "m3", name: "Rakib", phone: "" },
    ],
    meals: [
      // Arif: 3 + 2 = 5 meals in Dec (incl. 1 guest), 3 in Nov
      { id: "e1", memberId: "m1", date: "2026-12-01", breakfast: 1, lunch: 1, dinner: 1, guest: 0 },
      { id: "e2", memberId: "m1", date: "2026-12-02", breakfast: 0, lunch: 1, dinner: 0, guest: 1 },
      { id: "e3", memberId: "m1", date: "2026-11-30", breakfast: 1, lunch: 1, dinner: 1, guest: 0 },
      // Tanvir: 5 meals in Dec
      { id: "e4", memberId: "m2", date: "2026-12-01", breakfast: 1, lunch: 1, dinner: 1, guest: 0 },
      { id: "e5", memberId: "m2", date: "2026-12-02", breakfast: 1, lunch: 1, dinner: 0, guest: 0 },
      // Rakib: 5 meals in Dec (one half meal)
      { id: "e6", memberId: "m3", date: "2026-12-01", breakfast: 0.5, lunch: 1, dinner: 1, guest: 0 },
      { id: "e7", memberId: "m3", date: "2026-12-02", breakfast: 0.5, lunch: 1, dinner: 1, guest: 0 },
    ],
    bazar: [
      { id: "b1", date: "2026-12-01", buyerId: "m1", amount: 900, items: "Rice, dal" },
      { id: "b2", date: "2026-12-02", buyerId: "m2", amount: 600, items: "Chicken, oil" },
      { id: "b3", date: "2026-11-30", buyerId: "m1", amount: 300, items: "November bazar" },
    ],
    sharedCosts: [
      { id: "s1", date: "2026-12-01", category: "Wifi", amount: 600, note: "" },
      { id: "s2", date: "2026-12-01", category: "Maid", amount: 900, note: "Bua" },
      { id: "s3", date: "2026-11-01", category: "Wifi", amount: 600, note: "" },
    ],
    deposits: [
      { id: "d1", memberId: "m1", date: "2026-12-01", amount: 2000, note: "bKash" },
      { id: "d2", memberId: "m2", date: "2026-12-01", amount: 1000, note: "" },
      { id: "d3", memberId: "m3", date: "2026-12-01", amount: 500, note: "" },
      { id: "d4", memberId: "m1", date: "2026-11-01", amount: 999, note: "" },
    ],
  };
}

test("mealCount includes guest and half meals, ignores junk", () => {
  assert.equal(L.mealCount({ breakfast: 1, lunch: 1, dinner: 1, guest: 2 }), 5);
  assert.equal(L.mealCount({ breakfast: 0.5, lunch: 1, dinner: 0, guest: 0 }), 1.5);
  assert.equal(L.mealCount({ breakfast: -1, lunch: "x", dinner: 1 }), 1);
  assert.equal(L.mealCount(null), 0);
});

test("date and month validation reject impossible dates", () => {
  assert.equal(L.isValidDateString("2026-12-28"), true);
  assert.equal(L.isValidDateString("2026-02-30"), false);
  assert.equal(L.isValidDateString("28-12-2026"), false);
  assert.equal(L.isValidMonthString("2026-12"), true);
  assert.equal(L.isValidMonthString("2026-13"), false);
  assert.equal(L.monthOf("2026-12-28"), "2026-12");
});

test("monthly filtering keeps only that month", () => {
  const s = sampleState();
  assert.equal(L.filterByMonth(s.bazar, "2026-12").length, 2);
  assert.equal(L.filterByMonth(s.bazar, "").length, 3); // no month = all
  assert.equal(L.totalMeals(s.meals, "2026-12"), 15);
  assert.equal(L.totalMeals(s.meals, "2026-11"), 3);
  assert.equal(L.totalBazar(s.bazar, "2026-12"), 1500);
  assert.equal(L.totalSharedCosts(s.sharedCosts, "2026-12"), 1500);
  assert.equal(L.totalDeposits(s.deposits, "2026-12"), 3500);
});

test("meal rate = bazar / meals, zero-safe", () => {
  assert.equal(L.mealRate(1500, 15), 100);
  assert.equal(L.mealRate(1000, 3), 333.33);
  assert.equal(L.mealRate(1500, 0), 0);
  assert.equal(L.mealRate(0, 10), 0);
});

test("shared costs split equally, zero-member safe", () => {
  assert.equal(L.sharedSharePerMember(1500, 3), 500);
  assert.equal(L.sharedSharePerMember(1000, 3), 333.33);
  assert.equal(L.sharedSharePerMember(1500, 0), 0);
});

test("member balances: deposit - meal cost - shared share", () => {
  const rows = L.memberSummaries(sampleState(), "2026-12");
  // rate 100, share 500 each, everyone ate 5 meals -> cost 1000 each
  const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.equal(byName.Arif.meals, 5);
  assert.equal(byName.Arif.guestMeals, 1);
  assert.equal(byName.Arif.mealCost, 500);
  assert.equal(byName.Arif.sharedShare, 500);
  assert.equal(byName.Arif.bazarPaid, 900); // tracked, not double-counted
  assert.equal(byName.Arif.balance, 1000); // 2000 - 1000, gets back
  assert.equal(byName.Tanvir.balance, 0);
  assert.equal(byName.Rakib.balance, -500); // still has to pay
});

test("dashboard totals and fund balance", () => {
  const d = L.dashboard(sampleState(), "2026-12");
  assert.equal(d.memberCount, 3);
  assert.equal(d.totalMeals, 15);
  assert.equal(d.totalBazar, 1500);
  assert.equal(d.mealRate, 100);
  assert.equal(d.totalShared, 1500);
  assert.equal(d.sharedShare, 500);
  assert.equal(d.totalDeposits, 3500);
  assert.equal(d.totalCost, 3000);
  assert.equal(d.fundBalance, 500); // deposits - bazar - shared
});

test("settlement: who pays whom, short greedy list", () => {
  const rows = [
    { memberId: "a", name: "A", balance: -500 },
    { memberId: "b", name: "B", balance: 300 },
    { memberId: "c", name: "C", balance: 200 },
    { memberId: "d", name: "D", balance: 0 },
  ];
  assert.deepEqual(L.settlement(rows), [
    { fromId: "a", fromName: "A", toId: "b", toName: "B", amount: 300 },
    { fromId: "a", fromName: "A", toId: "c", toName: "C", amount: 200 },
  ]);
  // From the sample month: Rakib (-500) pays Arif (+1000) 500; rest is fund surplus.
  const s = L.settlement(L.memberSummaries(sampleState(), "2026-12"));
  assert.deepEqual(s, [
    { fromId: "m3", fromName: "Rakib", toId: "m1", toName: "Arif", amount: 500 },
  ]);
  assert.deepEqual(L.settlement([]), []);
});

test("validation catches bad entries", () => {
  const ids = ["m1", "m2"];
  assert.ok(L.validateMember({ name: "A" }).length > 0);
  assert.deepEqual(L.validateMember({ name: "Arif", phone: "01712345678" }), []);
  assert.ok(L.validateMeal({ memberId: "m1", date: "2026-12-01", breakfast: 0, lunch: 0, dinner: 0, guest: 0 }, ids).length > 0);
  assert.ok(L.validateMeal({ memberId: "ghost", date: "2026-12-01", lunch: 1 }, ids).length > 0);
  assert.deepEqual(L.validateMeal({ memberId: "m1", date: "2026-12-01", lunch: 1, guest: 1 }, ids), []);
  assert.ok(L.validateBazar({ date: "2026-12-01", buyerId: "m1", amount: 0 }, ids).length > 0);
  assert.deepEqual(L.validateBazar({ date: "2026-12-01", buyerId: "m1", amount: 850 }, ids), []);
  assert.ok(L.validateSharedCost({ date: "2026-12-01", category: "", amount: 600 }).length > 0);
  assert.ok(L.validateDeposit({ memberId: "ghost", date: "2026-12-01", amount: 1000 }, ids).length > 0);
});

test("validateState cleans good imports and rejects bad ones", () => {
  const good = L.validateState(sampleState());
  assert.equal(good.ok, true);
  assert.equal(good.state.members.length, 3);

  const bad = L.validateState({ members: "nope" });
  assert.equal(bad.ok, false);
  assert.equal(bad.state, null);

  const orphan = sampleState();
  orphan.meals.push({ id: "x", memberId: "ghost", date: "2026-12-03", lunch: 1 });
  assert.equal(L.validateState(orphan).ok, false);

  const coerced = L.validateState({
    members: [{ id: "m1", name: "  Arif  ", extra: "dropped" }],
    meals: [], bazar: [], sharedCosts: [], deposits: [],
  });
  assert.equal(coerced.ok, true);
  assert.equal(coerced.state.members[0].name, "Arif");
  assert.equal("extra" in coerced.state.members[0], false);
});

test("searchEntries is case-insensitive across fields", () => {
  const s = sampleState();
  assert.equal(L.searchEntries(s.bazar, "chicken", ["items", "date"]).length, 1);
  assert.equal(L.searchEntries(s.bazar, "2026-12", ["items", "date"]).length, 2);
  assert.equal(L.searchEntries(s.bazar, "", ["items"]).length, 3);
  assert.equal(L.searchEntries(s.bazar, "mutton", ["items"]).length, 0);
});

test("rounding and taka formatting", () => {
  assert.equal(L.round2(333.333), 333.33);
  assert.equal(L.round2("12.5"), 12.5);
  assert.equal(L.round2("junk"), 0);
  assert.equal(L.formatTaka(1234.5), "৳ 1,234.50");
  assert.equal(L.formatTaka(-500), "-৳ 500.00");
  assert.equal(L.formatTaka(100000), "৳ 1,00,000.00"); // lakh grouping
  assert.equal(L.formatNumber(15), "15");
  assert.equal(L.formatNumber(2.5), "2.5");
});

test("empty state dashboard does not crash or divide by zero", () => {
  const d = L.dashboard({ members: [], meals: [], bazar: [], sharedCosts: [], deposits: [] }, "2026-12");
  assert.equal(d.mealRate, 0);
  assert.equal(d.sharedShare, 0);
  assert.equal(d.fundBalance, 0);
  assert.deepEqual(d.settlement, []);
  assert.deepEqual(L.memberSummaries(null, "2026-12"), []);
});

console.log("\n" + passed + " tests passed");
