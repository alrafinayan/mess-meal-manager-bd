"use strict";
/* Mess Meal Manager BD — UI wiring. All money math lives in logic.js. */
(function () {
  var L = window.MessLogic;
  var STORAGE_KEY = "mess-meal-manager-bd-v1";

  function $(id) { return document.getElementById(id); }
  function esc(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function uid(prefix) {
    return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }
  function currentMonth() { return todayStr().slice(0, 7); }
  function monthLabel(month) {
    var names = ["January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"];
    var parts = month.split("-");
    return names[Number(parts[1]) - 1] + " " + parts[0];
  }

  /* ------------------------------ demo seed ------------------------------ */
  function seedData() {
    var now = new Date();
    var year = now.getFullYear();
    var mon = now.getMonth() + 1;
    var lastDay = Math.min(now.getDate(), 14);
    function date(day) {
      return year + "-" + String(mon).padStart(2, "0") + "-" + String(day).padStart(2, "0");
    }
    var members = [
      { id: "m-arif", name: "Arif Hossain", phone: "01712345678" },
      { id: "m-tanvir", name: "Tanvir Ahmed", phone: "01812345678" },
      { id: "m-rakib", name: "Rakib Hasan", phone: "" },
      { id: "m-shakil", name: "Shakil Khan", phone: "01912345678" },
    ];
    var meals = [];
    var bazarItems = [
      "Rice 10kg, dal, onion, oil", "Chicken 2kg, potato, spices",
      "Rui fish, vegetables, lemon", "Eggs, milk, bread, banana",
      "Beef 1.5kg, ginger, garlic", "Vegetables, dal, salt, chilli",
      "Chicken, rice, oil, onion",
    ];
    var bazar = [];
    members.forEach(function (member, mi) {
      for (var day = 1; day <= lastDay; day += 1) {
        // Deterministic pattern so the demo looks like a real mess month:
        // most days 3 meals, sometimes a missed breakfast, a guest now and then.
        var breakfast = (day + mi) % 5 === 0 ? 0 : 1;
        var lunch = (day * (mi + 1)) % 7 === 0 ? 0 : 1;
        var dinner = (day + mi * 2) % 6 === 0 ? 0 : 1;
        var guest = day === 6 && mi === 0 ? 2 : day === 11 && mi === 2 ? 1 : 0;
        if (breakfast + lunch + dinner + guest > 0) {
          meals.push({
            id: "meal-" + member.id + "-" + day, memberId: member.id, date: date(day),
            breakfast: breakfast, lunch: lunch, dinner: dinner, guest: guest,
          });
        }
      }
    });
    for (var b = 0; b < Math.ceil(lastDay / 2); b += 1) {
      bazar.push({
        id: "bazar-" + (b + 1),
        date: date(Math.min(b * 2 + 1, lastDay)),
        buyerId: members[b % members.length].id,
        amount: 720 + ((b * 137) % 480),
        items: bazarItems[b % bazarItems.length],
      });
    }
    return {
      members: members,
      meals: meals,
      bazar: bazar,
      sharedCosts: [
        { id: "shared-rent", date: date(1), category: "Rent share", amount: 12000, note: "Flat rent (4 members)" },
        { id: "shared-wifi", date: date(1), category: "Wifi", amount: 800, note: "Monthly broadband" },
        { id: "shared-gas", date: date(2), category: "Gas", amount: 1080, note: "Gas bill" },
        { id: "shared-maid", date: date(3), category: "Maid (bua)", amount: 2500, note: "Cooking + cleaning" },
      ],
      deposits: [
        { id: "dep-1", memberId: "m-arif", date: date(1), amount: 6500, note: "bKash" },
        { id: "dep-2", memberId: "m-tanvir", date: date(1), amount: 6000, note: "Cash" },
        { id: "dep-3", memberId: "m-rakib", date: date(2), amount: 6000, note: "bKash" },
        { id: "dep-4", memberId: "m-shakil", date: date(2), amount: 5500, note: "Cash — baki pore dibe" },
      ],
    };
  }

  /* ------------------------------- state --------------------------------- */
  function emptyState() {
    return { members: [], meals: [], bazar: [], sharedCosts: [], deposits: [] };
  }
  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return seedData();
      var checked = L.validateState(JSON.parse(raw));
      return checked.ok ? checked.state : seedData();
    } catch (err) {
      return seedData();
    }
  }
  var state = loadState();
  var selectedMonth = currentMonth();

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (err) { /* private mode */ }
  }
  function memberName(id) {
    var m = state.members.find(function (x) { return x.id === id; });
    return m ? m.name : "(removed member)";
  }
  function memberIds() { return state.members.map(function (m) { return m.id; }); }

  var statusTimer = null;
  function showStatus(message, isError) {
    var el = $("statusMsg");
    el.textContent = message;
    el.className = "status no-print" + (isError ? " error" : "");
    clearTimeout(statusTimer);
    if (!isError) statusTimer = setTimeout(function () { el.textContent = ""; }, 4500);
  }
  function fail(errors) { showStatus(errors.join(" "), true); }

  /* ------------------------------ rendering ------------------------------ */
  function fillMemberSelect(select, keepValue) {
    var previous = keepValue ? select.value : "";
    select.innerHTML = state.members.length
      ? state.members.map(function (m) {
          return '<option value="' + esc(m.id) + '">' + esc(m.name) + "</option>";
        }).join("")
      : '<option value="">— add a member first —</option>';
    if (previous && memberIds().includes(previous)) select.value = previous;
  }

  function rowActions(kind, id) {
    return '<div class="row-actions">' +
      '<button type="button" class="btn btn-ghost btn-small" data-edit="' + kind + '" data-id="' + esc(id) + '">Edit</button>' +
      '<button type="button" class="btn btn-danger btn-small" data-delete="' + kind + '" data-id="' + esc(id) + '">Delete</button></div>';
  }
  function emptyRow(cols, text) {
    return '<tr class="empty-row"><td colspan="' + cols + '">' + esc(text) + "</td></tr>";
  }
  function byDateDesc(a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }

  function render() {
    var d = L.dashboard(state, selectedMonth);

    $("statMeals").textContent = L.formatNumber(d.totalMeals);
    $("statMembers").textContent = d.memberCount + (d.memberCount === 1 ? " member" : " members");
    $("statBazar").textContent = L.formatTaka(d.totalBazar);
    $("statMealRate").textContent = L.formatTaka(d.mealRate);
    $("statShared").textContent = L.formatTaka(d.totalShared);
    $("statSharedShare").textContent = L.formatTaka(d.sharedShare) + " each";
    $("statDeposits").textContent = L.formatTaka(d.totalDeposits);
    var fundEl = $("statFund");
    fundEl.textContent = L.formatTaka(d.fundBalance);
    fundEl.className = d.fundBalance < 0 ? "neg" : "pos";
    $("statFundNote").textContent = d.fundBalance < 0
      ? "fund short — aro deposit lagbe"
      : "deposits − bazar − shared";

    $("reportTitle").textContent = "Monthly hisab — " + monthLabel(selectedMonth);
    $("summaryBody").innerHTML = d.summaries.length
      ? d.summaries.map(function (r) {
          var cls = r.balance < -0.004 ? "neg" : r.balance > 0.004 ? "pos" : "";
          var label = r.balance < -0.004 ? " (pay)" : r.balance > 0.004 ? " (gets back)" : "";
          return "<tr><td><strong>" + esc(r.name) + '</strong></td>' +
            '<td class="num">' + L.formatNumber(r.meals) + "</td>" +
            '<td class="num">' + L.formatNumber(r.guestMeals) + "</td>" +
            '<td class="num">' + L.formatTaka(r.mealCost) + "</td>" +
            '<td class="num">' + L.formatTaka(r.sharedShare) + "</td>" +
            '<td class="num">' + L.formatTaka(r.deposit) + "</td>" +
            '<td class="num">' + L.formatTaka(r.bazarPaid) + "</td>" +
            '<td class="num ' + cls + '"><strong>' + L.formatTaka(r.balance) + "</strong>" + label + "</td></tr>";
        }).join("")
      : emptyRow(8, "No members yet — add your mess members below to start the hisab.");
    $("summaryFoot").innerHTML = d.summaries.length
      ? "<tr><td>Total</td>" +
        '<td class="num">' + L.formatNumber(d.totalMeals) + "</td><td></td>" +
        '<td class="num">' + L.formatTaka(d.totalBazar) + "</td>" +
        '<td class="num">' + L.formatTaka(d.totalShared) + "</td>" +
        '<td class="num">' + L.formatTaka(d.totalDeposits) + "</td><td></td>" +
        '<td class="num">' + L.formatTaka(d.fundBalance) + "</td></tr>"
      : "";

    $("settlementList").innerHTML = d.settlement.length
      ? d.settlement.map(function (t) {
          return "<li><strong>" + esc(t.fromName) + '</strong><span class="arrow">→</span>' +
            "<strong>" + esc(t.toName) + '</strong><span class="amount">' +
            L.formatTaka(t.amount) + "</span></li>";
        }).join("")
      : '<li class="all-clear">✅ No settlement needed for ' + esc(monthLabel(selectedMonth)) +
        " — shobar hisab clear (or no entries yet).</li>";
    $("reportFoot").textContent =
      "Meal rate " + L.formatTaka(d.mealRate) + " · " + L.formatNumber(d.totalMeals) +
      " meals · bazar " + L.formatTaka(d.totalBazar) + " · shared " + L.formatTaka(d.totalShared) +
      " (" + L.formatTaka(d.sharedShare) + " each) · deposits " + L.formatTaka(d.totalDeposits) +
      " · mess fund " + L.formatTaka(d.fundBalance) + ".";

    // Members
    $("memberList").innerHTML = state.members.length
      ? state.members.map(function (m) {
          var summary = d.summaries.find(function (r) { return r.memberId === m.id; });
          return "<li><span class=\"member-left\"><span class=\"avatar\">" +
            esc(m.name.trim().charAt(0).toUpperCase()) + '</span><span class="who"><strong>' +
            esc(m.name) + "</strong><small>" +
            esc(m.phone || "no phone") + " · " +
            (summary ? L.formatNumber(summary.meals) + " meals · balance " + L.formatTaka(summary.balance) : "") +
            "</small></span></span>" + rowActions("member", m.id) + "</li>";
        }).join("")
      : '<li class="hint">No members yet.</li>';

    fillMemberSelect($("mealMember"), true);
    fillMemberSelect($("bazarBuyer"), true);
    fillMemberSelect($("depositMember"), true);

    // Meals (month + search)
    var mealQuery = $("mealSearch").value;
    var meals = L.filterByMonth(state.meals, selectedMonth)
      .map(function (e) { return Object.assign({}, e, { memberName: memberName(e.memberId) }); });
    meals = L.searchEntries(meals, mealQuery, ["memberName", "date"]).sort(byDateDesc);
    $("mealBody").innerHTML = meals.length
      ? meals.map(function (e) {
          return "<tr><td>" + esc(e.date) + "</td><td>" + esc(e.memberName) + "</td>" +
            '<td class="num">' + L.formatNumber(e.breakfast) + "</td>" +
            '<td class="num">' + L.formatNumber(e.lunch) + "</td>" +
            '<td class="num">' + L.formatNumber(e.dinner) + "</td>" +
            '<td class="num">' + L.formatNumber(e.guest) + "</td>" +
            '<td class="num"><strong>' + L.formatNumber(L.mealCount(e)) + "</strong></td>" +
            "<td>" + rowActions("meal", e.id) + "</td></tr>";
        }).join("")
      : emptyRow(8, "No meal entries for " + monthLabel(selectedMonth) + ".");

    // Bazar
    var bazar = L.filterByMonth(state.bazar, selectedMonth)
      .map(function (e) { return Object.assign({}, e, { buyerName: memberName(e.buyerId) }); });
    bazar = L.searchEntries(bazar, $("bazarSearch").value, ["items", "buyerName", "date"]).sort(byDateDesc);
    $("bazarBody").innerHTML = bazar.length
      ? bazar.map(function (e) {
          return "<tr><td>" + esc(e.date) + "</td><td>" + esc(e.buyerName) +
            '</td><td class="wrap-cell">' + esc(e.items || "—") + "</td>" +
            '<td class="num">' + L.formatTaka(e.amount) + "</td>" +
            "<td>" + rowActions("bazar", e.id) + "</td></tr>";
        }).join("")
      : emptyRow(5, "No bazar entries for " + monthLabel(selectedMonth) + ".");

    // Shared costs
    var shared = L.searchEntries(
      L.filterByMonth(state.sharedCosts, selectedMonth),
      $("sharedSearch").value, ["category", "note", "date"]).sort(byDateDesc);
    $("sharedBody").innerHTML = shared.length
      ? shared.map(function (e) {
          return "<tr><td>" + esc(e.date) + "</td><td>" + esc(e.category) +
            '</td><td class="wrap-cell">' + esc(e.note || "—") + "</td>" +
            '<td class="num">' + L.formatTaka(e.amount) + "</td>" +
            "<td>" + rowActions("shared", e.id) + "</td></tr>";
        }).join("")
      : emptyRow(5, "No shared costs for " + monthLabel(selectedMonth) + ".");

    // Deposits
    var deposits = L.filterByMonth(state.deposits, selectedMonth)
      .map(function (e) { return Object.assign({}, e, { memberName: memberName(e.memberId) }); });
    deposits = L.searchEntries(deposits, $("depositSearch").value, ["memberName", "note", "date"]).sort(byDateDesc);
    $("depositBody").innerHTML = deposits.length
      ? deposits.map(function (e) {
          return "<tr><td>" + esc(e.date) + "</td><td>" + esc(e.memberName) +
            '</td><td class="wrap-cell">' + esc(e.note || "—") + "</td>" +
            '<td class="num">' + L.formatTaka(e.amount) + "</td>" +
            "<td>" + rowActions("deposit", e.id) + "</td></tr>";
        }).join("")
      : emptyRow(5, "No deposits for " + monthLabel(selectedMonth) + ".");
  }

  function update() { save(); render(); }

  /* --------------------------- form handling ----------------------------- */
  function resetForm(formId, editId, submitId, addLabel, cancelId) {
    $(formId).reset();
    $(editId).value = "";
    $(submitId).textContent = addLabel;
    $(cancelId).hidden = true;
    setDefaultDates();
  }
  function setDefaultDates() {
    var t = todayStr();
    ["mealDate", "bazarDate", "sharedDate", "depositDate"].forEach(function (id) {
      if (!$(id).value) $(id).value = t;
    });
    if (!$("mealBreakfast").value) $("mealBreakfast").value = 1;
    if (!$("mealLunch").value) $("mealLunch").value = 1;
    if (!$("mealDinner").value) $("mealDinner").value = 1;
    if (!$("mealGuest").value) $("mealGuest").value = 0;
  }

  $("memberForm").addEventListener("submit", function (event) {
    event.preventDefault();
    var member = { name: $("memberName").value.trim(), phone: $("memberPhone").value.trim() };
    var errors = L.validateMember(member);
    if (errors.length) return fail(errors);
    var editId = $("memberEditId").value;
    if (editId) {
      var existing = state.members.find(function (m) { return m.id === editId; });
      if (existing) { existing.name = member.name; existing.phone = member.phone; }
      showStatus("Member updated: " + member.name);
    } else {
      state.members.push({ id: uid("m"), name: member.name, phone: member.phone });
      showStatus("Member added: " + member.name);
    }
    resetForm("memberForm", "memberEditId", "memberSubmitBtn", "Add member", "memberCancelBtn");
    update();
  });
  $("memberCancelBtn").addEventListener("click", function () {
    resetForm("memberForm", "memberEditId", "memberSubmitBtn", "Add member", "memberCancelBtn");
  });

  $("mealForm").addEventListener("submit", function (event) {
    event.preventDefault();
    var entry = {
      memberId: $("mealMember").value,
      date: $("mealDate").value,
      breakfast: Number($("mealBreakfast").value) || 0,
      lunch: Number($("mealLunch").value) || 0,
      dinner: Number($("mealDinner").value) || 0,
      guest: Number($("mealGuest").value) || 0,
    };
    var errors = L.validateMeal(entry, memberIds());
    if (errors.length) return fail(errors);
    var editId = $("mealEditId").value;
    if (editId) {
      var i = state.meals.findIndex(function (e) { return e.id === editId; });
      if (i >= 0) state.meals[i] = Object.assign({ id: editId }, entry);
      showStatus("Meal entry updated for " + memberName(entry.memberId) + ".");
    } else {
      state.meals.push(Object.assign({ id: uid("meal") }, entry));
      showStatus("Meals added: " + memberName(entry.memberId) + " — " +
        L.formatNumber(L.mealCount(entry)) + " meal(s) on " + entry.date + ".");
    }
    selectedMonth = entry.date.slice(0, 7);
    $("monthFilter").value = selectedMonth;
    resetForm("mealForm", "mealEditId", "mealSubmitBtn", "Add meal entry", "mealCancelBtn");
    update();
  });
  $("mealCancelBtn").addEventListener("click", function () {
    resetForm("mealForm", "mealEditId", "mealSubmitBtn", "Add meal entry", "mealCancelBtn");
  });

  $("bazarForm").addEventListener("submit", function (event) {
    event.preventDefault();
    var entry = {
      date: $("bazarDate").value,
      buyerId: $("bazarBuyer").value,
      amount: L.round2($("bazarAmount").value),
      items: $("bazarItems").value.trim(),
    };
    var errors = L.validateBazar(entry, memberIds());
    if (errors.length) return fail(errors);
    var editId = $("bazarEditId").value;
    if (editId) {
      var i = state.bazar.findIndex(function (e) { return e.id === editId; });
      if (i >= 0) state.bazar[i] = Object.assign({ id: editId }, entry);
      showStatus("Bazar entry updated.");
    } else {
      state.bazar.push(Object.assign({ id: uid("bazar") }, entry));
      showStatus("Bazar added: " + L.formatTaka(entry.amount) + " by " + memberName(entry.buyerId) + ".");
    }
    selectedMonth = entry.date.slice(0, 7);
    $("monthFilter").value = selectedMonth;
    resetForm("bazarForm", "bazarEditId", "bazarSubmitBtn", "Add bazar", "bazarCancelBtn");
    update();
  });
  $("bazarCancelBtn").addEventListener("click", function () {
    resetForm("bazarForm", "bazarEditId", "bazarSubmitBtn", "Add bazar", "bazarCancelBtn");
  });

  $("sharedForm").addEventListener("submit", function (event) {
    event.preventDefault();
    var entry = {
      date: $("sharedDate").value,
      category: $("sharedCategory").value,
      amount: L.round2($("sharedAmount").value),
      note: $("sharedNote").value.trim(),
    };
    var errors = L.validateSharedCost(entry);
    if (errors.length) return fail(errors);
    var editId = $("sharedEditId").value;
    if (editId) {
      var i = state.sharedCosts.findIndex(function (e) { return e.id === editId; });
      if (i >= 0) state.sharedCosts[i] = Object.assign({ id: editId }, entry);
      showStatus("Shared cost updated.");
    } else {
      state.sharedCosts.push(Object.assign({ id: uid("shared") }, entry));
      showStatus("Shared cost added: " + entry.category + " " + L.formatTaka(entry.amount) + ".");
    }
    selectedMonth = entry.date.slice(0, 7);
    $("monthFilter").value = selectedMonth;
    resetForm("sharedForm", "sharedEditId", "sharedSubmitBtn", "Add shared cost", "sharedCancelBtn");
    update();
  });
  $("sharedCancelBtn").addEventListener("click", function () {
    resetForm("sharedForm", "sharedEditId", "sharedSubmitBtn", "Add shared cost", "sharedCancelBtn");
  });

  $("depositForm").addEventListener("submit", function (event) {
    event.preventDefault();
    var entry = {
      memberId: $("depositMember").value,
      date: $("depositDate").value,
      amount: L.round2($("depositAmount").value),
      note: $("depositNote").value.trim(),
    };
    var errors = L.validateDeposit(entry, memberIds());
    if (errors.length) return fail(errors);
    var editId = $("depositEditId").value;
    if (editId) {
      var i = state.deposits.findIndex(function (e) { return e.id === editId; });
      if (i >= 0) state.deposits[i] = Object.assign({ id: editId }, entry);
      showStatus("Deposit updated.");
    } else {
      state.deposits.push(Object.assign({ id: uid("dep") }, entry));
      showStatus("Deposit added: " + memberName(entry.memberId) + " " + L.formatTaka(entry.amount) + ".");
    }
    selectedMonth = entry.date.slice(0, 7);
    $("monthFilter").value = selectedMonth;
    resetForm("depositForm", "depositEditId", "depositSubmitBtn", "Add deposit", "depositCancelBtn");
    update();
  });
  $("depositCancelBtn").addEventListener("click", function () {
    resetForm("depositForm", "depositEditId", "depositSubmitBtn", "Add deposit", "depositCancelBtn");
  });

  /* ------------------------- edit / delete rows -------------------------- */
  function startEdit(kind, id) {
    if (kind === "member") {
      var m = state.members.find(function (x) { return x.id === id; });
      if (!m) return;
      $("memberEditId").value = m.id;
      $("memberName").value = m.name;
      $("memberPhone").value = m.phone || "";
      $("memberSubmitBtn").textContent = "Save member";
      $("memberCancelBtn").hidden = false;
      $("memberName").focus();
    } else if (kind === "meal") {
      var e = state.meals.find(function (x) { return x.id === id; });
      if (!e) return;
      $("mealEditId").value = e.id;
      $("mealMember").value = e.memberId;
      $("mealDate").value = e.date;
      $("mealBreakfast").value = e.breakfast;
      $("mealLunch").value = e.lunch;
      $("mealDinner").value = e.dinner;
      $("mealGuest").value = e.guest;
      $("mealSubmitBtn").textContent = "Save meal entry";
      $("mealCancelBtn").hidden = false;
    } else if (kind === "bazar") {
      var b = state.bazar.find(function (x) { return x.id === id; });
      if (!b) return;
      $("bazarEditId").value = b.id;
      $("bazarDate").value = b.date;
      $("bazarBuyer").value = b.buyerId;
      $("bazarAmount").value = b.amount;
      $("bazarItems").value = b.items || "";
      $("bazarSubmitBtn").textContent = "Save bazar";
      $("bazarCancelBtn").hidden = false;
    } else if (kind === "shared") {
      var s = state.sharedCosts.find(function (x) { return x.id === id; });
      if (!s) return;
      $("sharedEditId").value = s.id;
      $("sharedDate").value = s.date;
      $("sharedCategory").value = s.category;
      $("sharedAmount").value = s.amount;
      $("sharedNote").value = s.note || "";
      $("sharedSubmitBtn").textContent = "Save shared cost";
      $("sharedCancelBtn").hidden = false;
    } else if (kind === "deposit") {
      var dep = state.deposits.find(function (x) { return x.id === id; });
      if (!dep) return;
      $("depositEditId").value = dep.id;
      $("depositMember").value = dep.memberId;
      $("depositDate").value = dep.date;
      $("depositAmount").value = dep.amount;
      $("depositNote").value = dep.note || "";
      $("depositSubmitBtn").textContent = "Save deposit";
      $("depositCancelBtn").hidden = false;
    }
  }

  function deleteEntry(kind, id) {
    if (kind === "member") {
      var m = state.members.find(function (x) { return x.id === id; });
      var linked = state.meals.some(function (e) { return e.memberId === id; }) ||
        state.deposits.some(function (e) { return e.memberId === id; }) ||
        state.bazar.some(function (e) { return e.buyerId === id; });
      var warning = linked
        ? "This member has meal/deposit/bazar entries. Deleting the member also deletes those entries. Continue?"
        : "Delete member " + (m ? m.name : "") + "?";
      if (!window.confirm(warning)) return;
      state.members = state.members.filter(function (x) { return x.id !== id; });
      state.meals = state.meals.filter(function (e) { return e.memberId !== id; });
      state.deposits = state.deposits.filter(function (e) { return e.memberId !== id; });
      state.bazar = state.bazar.filter(function (e) { return e.buyerId !== id; });
      showStatus("Member deleted.");
    } else {
      var map = { meal: "meals", bazar: "bazar", shared: "sharedCosts", deposit: "deposits" };
      var key = map[kind];
      if (!key || !window.confirm("Delete this entry?")) return;
      state[key] = state[key].filter(function (e) { return e.id !== id; });
      showStatus("Entry deleted.");
    }
    update();
  }

  document.addEventListener("click", function (event) {
    var editBtn = event.target.closest("[data-edit]");
    var deleteBtn = event.target.closest("[data-delete]");
    if (editBtn) startEdit(editBtn.dataset.edit, editBtn.dataset.id);
    if (deleteBtn) deleteEntry(deleteBtn.dataset.delete, deleteBtn.dataset.id);
  });

  /* --------------------- month, search, data tools ----------------------- */
  $("monthFilter").addEventListener("change", function () {
    if (L.isValidMonthString(this.value)) {
      selectedMonth = this.value;
      render();
    }
  });
  ["mealSearch", "bazarSearch", "sharedSearch", "depositSearch"].forEach(function (id) {
    $(id).addEventListener("input", render);
  });

  $("exportBtn").addEventListener("click", function () {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "mess-meal-manager-" + selectedMonth + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showStatus("Backup exported as JSON.");
  });

  $("importBtn").addEventListener("click", function () { $("importFile").click(); });
  $("importFile").addEventListener("change", function () {
    var file = this.files && this.files[0];
    this.value = "";
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var checked = L.validateState(JSON.parse(String(reader.result)));
        if (!checked.ok) return fail(["Import failed: " + checked.errors[0]]);
        if (!window.confirm("Replace current data with the imported file?")) return;
        state = checked.state;
        showStatus("Data imported successfully.");
        update();
      } catch (err) {
        fail(["Import failed: that file is not valid JSON."]);
      }
    };
    reader.readAsText(file);
  });

  $("resetDemoBtn").addEventListener("click", function () {
    if (!window.confirm("Replace everything with the demo data?")) return;
    state = seedData();
    selectedMonth = currentMonth();
    $("monthFilter").value = selectedMonth;
    showStatus("Demo data restored.");
    update();
  });
  $("clearBtn").addEventListener("click", function () {
    if (!window.confirm("Clear ALL members and entries? Export a backup first if unsure.")) return;
    state = emptyState();
    showStatus("All data cleared. Add your members to start fresh.");
    update();
  });
  $("printBtn").addEventListener("click", function () { window.print(); });

  /* -------------------------------- init --------------------------------- */
  $("monthFilter").value = selectedMonth;
  setDefaultDates();
  save();
  render();
})();
