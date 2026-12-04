/* Integrates the existing ReelTime screens with the browser OOAD model layer. */
(function () {
  const readList = key => {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(value) ? value : [];
    } catch (error) {
      console.error(`Could not read ${key} from local storage.`, error);
      return [];
    }
  };
  const readObject = key => {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch (error) {
      console.error(`Could not read ${key} from local storage.`, error);
      return {};
    }
  };
  const finiteAmount = value => {
    const amount = Number(value);
    return Number.isFinite(amount) && amount >= 0 ? amount : 0;
  };
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
  const orderAmount = order => {
    const stored = Number(order.totalAmount ?? order.total);
    if (Number.isFinite(stored) && stored >= 0) return stored;
    return (Array.isArray(order.items) ? order.items : []).reduce((sum, item) => {
      const price = finiteAmount(item.price ?? item.foodItem?.price);
      const quantity = Number(item.qty ?? item.quantity) || 1;
      return sum + price * quantity;
    }, 0);
  };
  const orderCreatedAt = order => {
    const stored = Date.parse(order.createdAt || order.date || order.orderDate || "");
    return Number.isFinite(stored) ? stored : 0;
  };
  const modificationRemainingMs = order =>
    Math.max(0, orderCreatedAt(order) + 10 * 60 * 1000 - Date.now());
  const canModifyFoodOrder = order =>
    Boolean(order) &&
    ["Pending", "Confirmed"].includes(order.status) &&
    modificationRemainingMs(order) > 0;
  const formatRemainingTime = milliseconds => {
    const totalSeconds = Math.ceil(milliseconds / 1000);
    return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
  };
  const bookingAmount = booking => finiteAmount(booking.totalAmount ?? booking.total);
  const localDateString = date => {
    const value = date instanceof Date ? date : new Date(date);
    const offset = value.getTimezoneOffset();
    return new Date(value.getTime() - offset * 60 * 1000).toISOString().slice(0, 10);
  };
  const todayDate = () => localDateString(new Date());
  const bookingShowDate = booking => {
    const explicitDate = booking.showDate || booking.show?.showDate;
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(explicitDate || ""))) return explicitDate;
    const showIdDate = String(booking.showId || booking.show?.showId || "").split("|")[2];
    if (/^\d{4}-\d{2}-\d{2}$/.test(showIdDate || "")) return showIdDate;
    const legacyDate = Date.parse(explicitDate || booking.bookingDate || booking.date || "");
    return Number.isFinite(legacyDate) ? localDateString(new Date(legacyDate)) : todayDate();
  };
  const orderedFoodName = item => {
    const food = item.foodItem || {};
    const itemId = food.foodId ?? food.comboId;
    return food.foodName || item.name ||
      foods.find(menuItem => String(menuItem.id) === String(itemId))?.name ||
      "Food item";
  };
  const bookingShowKey = booking => {
    const savedShowId = String(booking.showId || booking.show?.showId || "");
    if (savedShowId.split("|").length === 4) return savedShowId;
    const movieId = booking.movieId ?? booking.show?.movie?.movieId;
    const movie = movies.find(item => item.id === movieId || item.title === booking.movie);
    return keyForShow(movie?.id ?? movieId, booking.theatre, bookingShowDate(booking), booking.time);
  };
  const persistBookings = () => localStorage.setItem(
    "rtBookings",
    JSON.stringify(bookings, (key, value) =>
      key === "booking" && value?.bookingId ? { bookingId: value.bookingId } : value
    )
  );
  const persistOrders = () => {
    orders.forEach(order => {
      const amount = orderAmount(order);
      order.totalAmount = amount;
      order.total = amount;
      order.date = order.date || order.orderDate || new Date().toLocaleString();
      order.orderDate = order.orderDate || order.date;
      order.items = Array.isArray(order.items) ? order.items : [];
    });
    localStorage.setItem("rtOrders", JSON.stringify(orders.map(order => {
      const amount = orderAmount(order);
      return { ...order, totalAmount: amount, total: amount };
    })));
  };
  let paymentRecords = readList("rtPayments");
  let refundRecords = readList("rtRefunds");
  let schedules = readObject("rtSchedules");
  let blockedSeats = readObject("rtBlockedSeats");
  let feedbackRecords = readList("rtFoodFeedback");
  let otpLoginCode = "";
  let otpLoginEmail = "";
  let resetCode = "";
  let resetEmail = "";
  let activePayment = null;
  let nextPaymentTestOutcome = null;
  let pendingAuthAction = null;
  let foodEditRows = {};

  const theatreOptions = ["ReelTime Vellore", "Galaxy Multiplex"];
  const defaultTimes = ["10:00 AM", "1:30 PM", "6:30 PM", "9:45 PM"];
  const legacyShowKey = (movieId, theatre, time) => `${movieId}|${theatre}|${time}`;
  const keyForShow = (movieId, theatre, date, time) => `${movieId}|${theatre}|${date}|${time}`;
  const selectedShowKey = () => keyForShow(
    selectedMovie?.id,
    document.getElementById("bookingTheatre").value,
    document.getElementById("bookingDate").value,
    document.getElementById("bookingTime").value
  );
  const activeBookings = () => bookings.filter(booking =>
    !["Cancelled", "Cancelled — refund pending"].includes(booking.status)
  );
  const ticketPrice = (movie, theatre, date, time) => {
    const schedule = schedules[keyForShow(movie.id, theatre, date, time)] ||
      schedules[legacyShowKey(movie.id, theatre, time)];
    return finiteAmount(schedule?.ticketPrice ?? movie.price);
  };
  const buildShow = (movie, theatreName, date, time) => {
    const movieModel = new OOAD.Movie(movie.id, movie.title, movie.genre, movie.duration, movie);
    const theatreModel = new OOAD.Theatre(theatreName, theatreName, theatreName);
    return new OOAD.Show(
      keyForShow(movie.id, theatreName, date, time),
      time,
      ticketPrice(movie, theatreName, date, time),
      movieModel,
      theatreModel
    );
  };
  const reserveSeatsForPayment = () => {
    const theatre = document.getElementById("bookingTheatre").value;
    const date = document.getElementById("bookingDate").value;
    const time = document.getElementById("bookingTime").value;
    const show = buildShow(selectedMovie, theatre, date, time);
    const latestBookings = readList("rtBookings");
    const unavailable = new Set([
      "A3", "A4", "A9", "B2", "B7", "C5", "C6",
      ...(blockedSeats[show.showId] || []),
      ...latestBookings
        .filter(booking =>
          !["Cancelled", "Cancelled — refund pending"].includes(booking.status) &&
          bookingShowKey(booking) === show.showId
        )
        .flatMap(booking => booking.seats || [])
    ]);
    const seatModels = Array.from({ length: 32 }, (_, index) => {
      const seatNo = `${String.fromCharCode(65 + Math.floor(index / 8))}${index % 8 + 1}`;
      return new OOAD.Seat(seatNo, "Standard", unavailable.has(seatNo) ? "Reserved" : "Available");
    });
    const byNumber = new Map(seatModels.map(seat => [seat.seatNo, seat]));
    if (!selectedSeats.every(seatNo => byNumber.get(seatNo)?.reserveSeat())) return null;
    show.seats = selectedSeats.map(seatNo => byNumber.get(seatNo));
    return show;
  };
  const persistPayments = () => localStorage.setItem("rtPayments", JSON.stringify(paymentRecords));
  const persistRefunds = () => localStorage.setItem("rtRefunds", JSON.stringify(refundRecords));
  const persistSchedules = () => localStorage.setItem("rtSchedules", JSON.stringify(schedules));
  const persistBlockedSeats = () => localStorage.setItem("rtBlockedSeats", JSON.stringify(blockedSeats));
  const refundableBalance = (referenceId, excludingRefundId = "") => {
    const paid = paymentRecords
      .filter(payment => payment.referenceId === referenceId && payment.status === "Success")
      .reduce((sum, payment) => sum + finiteAmount(payment.amount), 0);
    const refundedOrReserved = refundRecords
      .filter(refund => refund.referenceId === referenceId &&
        refund.refundID !== excludingRefundId && refund.status !== "Rejected")
      .reduce((sum, refund) => sum + finiteAmount(refund.amount), 0);
    return Math.max(0, paid - refundedOrReserved);
  };
  const netPaidForFoodOrder = referenceId => {
    const paid = paymentRecords
      .filter(payment => payment.referenceId === referenceId && payment.status === "Success" &&
        ["food", "food-adjustment"].includes(payment.kind))
      .reduce((sum, payment) => sum + finiteAmount(payment.amount), 0);
    const refunded = refundRecords
      .filter(refund => refund.referenceId === referenceId && refund.status === "Refunded")
      .reduce((sum, refund) => sum + finiteAmount(refund.amount), 0);
    return Math.max(0, paid - refunded);
  };

  bookings = readList("rtBookings");
  orders = readList("rtOrders");
  persistOrders();

  function renderMoviesIntegrated() {
    const query = (document.getElementById("searchMovie")?.value || "").trim();
    const movieModels = movies.map(movie => new OOAD.Movie(
      movie.id,
      movie.title,
      movie.genre,
      movie.duration,
      movie
    ));
    const service = new OOAD.BookingService(movieModels);
    const manager = new OOAD.BookingManager(service);
    const matches = manager.searchMovie(query);
    const matchingIds = new Set(matches.map(movie => movie.movieId));
    const result = movies.filter(movie => matchingIds.has(movie.id));
    document.getElementById("movieGrid").innerHTML =
      result.map(movieCard).join("") || '<div class="empty">No movies match your search.</div>';
  }

  function renderSeatsIntegrated() {
    const theatre = document.getElementById("bookingTheatre").value;
    const date = document.getElementById("bookingDate").value;
    const time = document.getElementById("bookingTime").value;
    const show = buildShow(selectedMovie, theatre, date, time);
    const occupied = new Set([
      "A3", "A4", "A9", "B2", "B7", "C5", "C6",
      ...activeBookings()
        .filter(booking => bookingShowKey(booking) === show.showId)
        .flatMap(booking => booking.seats || [])
    ]);
    const blocked = new Set(blockedSeats[show.showId] || []);
    const service = new OOAD.BookingService([]);
    const available = new Set(
      service.checkSeats(Object.assign(show, {
        seats: Array.from({ length: 32 }, (_, index) =>
          new OOAD.Seat(`${String.fromCharCode(65 + Math.floor(index / 8))}${index % 8 + 1}`)
        )
      })).map(seat => seat.seatNo)
    );
    const letters = ["A", "B", "C", "D"];
    const html = letters.map(row => {
      let rowHtml = `<div class="rowlabel" style="grid-column:1/-1">${row} ROW</div>`;
      for (let column = 1; column <= 8; column += 1) {
        const seat = `${row}${column}`;
        const unavailable = !available.has(seat) || occupied.has(seat) || blocked.has(seat);
        const isSelected = selectedSeats.includes(seat);
        rowHtml += `<button class="seat ${unavailable ? "taken" : isSelected ? "selected" : ""}" ${unavailable ? "disabled" : ""} onclick="toggleSeat('${seat}')">${column}</button>`;
      }
      return rowHtml;
    }).join("");
    document.getElementById("seatGrid").innerHTML = html;
    document.getElementById("seatSummary").innerHTML =
      `<div class="summary-line"><span>Movie</span><b>${selectedMovie.title}</b></div>` +
      `<div class="summary-line"><span>Show date</span><b>${date}</b></div>` +
      `<div class="summary-line"><span>Seats</span><b>${selectedSeats.join(", ") || "None selected"}</b></div>` +
      `<div class="summary-line"><span>Ticket price</span><b>${money(ticketPrice(selectedMovie, theatre, date, time))} per seat</b></div>` +
      `<div class="summary-line"><span>Ticket total</span><b class="price">${money(selectedSeats.length * ticketPrice(selectedMovie, theatre, date, time))}</b></div>`;
  }

  function toggleSeatIntegrated(seat) {
    const occupied = activeBookings().some(booking =>
      bookingShowKey(booking) === selectedShowKey() &&
      (booking.seats || []).includes(seat)
    );
    if (occupied || (blockedSeats[selectedShowKey()] || []).includes(seat)) {
      notify(`${seat} is no longer available for this show.`);
      renderSeatsIntegrated();
      return;
    }
    selectedSeats = selectedSeats.includes(seat)
      ? selectedSeats.filter(current => current !== seat)
      : [...selectedSeats, seat];
    renderSeatsIntegrated();
  }

  function saveReceipt(payment, referenceId) {
    const receipt = new OOAD.Receipt(
      `R-${payment.paymentID}`,
      new Date().toLocaleString(),
      payment.amount
    );
    payment.receipt = receipt;
    payment.referenceId = referenceId;
    return receipt;
  }

  function makePayment(methodName, amount, outcome, referenceId, kind, checkoutDetails = {}) {
    const methodTypes = {
      "UPI": OOAD.UPI,
      "Debit Card": OOAD.DebitCard,
      "Credit Card": OOAD.CreditCard,
      "Net Banking": OOAD.NetBanking,
      "Wallet": OOAD.DigitalWallet
    };
    const PaymentMethod = methodTypes[methodName] || OOAD.PaymentMethod;
    const payment = new OOAD.Payment(
      `P-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      amount,
      "Pending",
      { paymentGateway: new OOAD.PaymentGateway("DEMO-GATEWAY") }
    );
    payment.referenceId = referenceId;
    payment.kind = kind;
    payment.owner = currentUser?.email || "demo-customer";
    payment.attemptedAt = new Date().toLocaleString();
    payment.methodName = methodName;
    payment.checkoutDetails = checkoutDetails;
    const method = new PaymentMethod(`METHOD-${methodName}`);
    if (!method.validateDetails(document.getElementById("payDetail")?.value || methodName)) {
      payment.status = "Failed";
      payment.failureReason = "Payment method details were not valid.";
      paymentRecords.unshift(payment);
      persistPayments();
      return payment;
    }
    method.pay(payment);
    if (!payment.paymentGateway.verifyTransaction(payment)) {
      payment.paymentGateway.processPayment(payment, "failure");
    } else if (outcome) {
      payment.paymentGateway.processPayment(payment, outcome);
    } else {
      payment.paymentGateway.processPayment(payment);
    }
    if (payment.status === "Success") saveReceipt(payment, referenceId);
    paymentRecords.unshift(payment);
    persistPayments();
    return payment;
  }

  function openPaymentIntegrated(kind, amount, details = {}) {
    if (currentUser?.role !== "Customer") {
      if (currentUser) {
        notify("Log out and sign in with a Customer account to make a booking or payment.");
      } else {
        pendingAuthAction = { type: "payment", kind, amount: Number(amount), details };
        notify("Log in as a Customer to continue to simulated payment.");
        setAuthModeIntegrated("login");
        showPageIntegrated("account");
      }
      return;
    }
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      notify("The amount must be greater than zero.");
      return;
    }
    if (kind === "booking" && details.bookingDetails) {
      selectedMovie = movies.find(movie =>
        String(movie.id) === String(details.bookingDetails.movieId)
      );
      selectedSeats = [...(details.bookingDetails.seats || [])];
      document.getElementById("bookingTheatre").value = details.bookingDetails.theatre;
      document.getElementById("bookingDate").value = details.bookingDetails.showDate || todayDate();
      document.getElementById("bookingTime").value = details.bookingDetails.time;
    }
    activePayment = { kind, amount: Number(amount), ...details };
    pendingPayment = activePayment;
    document.getElementById("paymentAmount").innerHTML =
      `<span>Amount payable</span><b class="price">${money(activePayment.amount)}</b>`;
    document.getElementById("paymentMessage").classList.remove("show");
    document.querySelector("#paymentModal .primary").textContent = "Pay Now";
    renderPaymentFields();
    document.getElementById("paymentModal").style.display = "flex";
  }

  function renderHistoryIntegrated() {
    const bookingList = document.getElementById("bookingList");
    const customerBookings = bookings.filter(booking => booking.owner === currentUser?.email);
    bookingList.innerHTML = customerBookings.length ? customerBookings.map(booking => {
      const seats = Array.isArray(booking.seats) ? booking.seats : [];
      const successfulPayment = paymentRecords.find(payment =>
        payment.referenceId === booking.id && payment.status === "Success"
      ) || (booking.paymentRecord?.status === "Success" ? booking.paymentRecord : null);
      const refund = refundRecords.find(item => item.kind === "booking" && item.referenceId === booking.id);
      const cancelAction = booking.status === "Confirmed"
        ? `<button class="secondary" onclick="cancelBooking('${booking.id}')">Request cancellation</button>`
        : "";
      const refundAction = refund
        ? `<div class="meta">Refund request: ${refund.status} · Simulated refund</div>`
        : ["Cancellation requested", "Cancelled"].includes(booking.status) && successfulPayment
          ? `<button class="secondary" onclick="requestBookingRefund('${booking.id}')">Request Refund</button>`
          : `<div class="meta">Refund unavailable: submit a cancellation request and wait for approval; payment must be successful.</div>`;
      return `<div class="listitem"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><strong>${booking.movie}</strong><span class="status">${booking.status}</span></div><div class="meta">Booking ${booking.id} · ${booking.date}</div><div class="summary-line"><span>${booking.theatre} · ${bookingShowDate(booking)} · ${booking.time}</span><b>Seats ${seats.join(", ")}</b></div><div class="summary-line"><span>${booking.payment || "Payment details unavailable"}</span><b>${money(bookingAmount(booking))}</b></div><button class="secondary" onclick="ticket('${booking.id}')">View e-ticket / receipt</button> ${cancelAction} ${refundAction}<div id="ticket-${booking.id}"></div></div>`;
    }).join("") : '<div class="empty">No bookings yet. Pick a movie to get started.</div>';
    const ordersTarget = document.getElementById("foodOrders");
    const customerOrders = orders.filter(order => order.owner === currentUser?.email);
    ordersTarget.innerHTML = customerOrders.length ? customerOrders.map(order => {
      const canCancel = ["Pending", "Confirmed"].includes(order.status);
      const refundInReview = refundRecords.some(refund =>
        refund.referenceId === order.id && ["Requested", "Approved"].includes(refund.status)
      );
      const canEdit = canModifyFoodOrder(order) && order.owner === currentUser?.email &&
        !order.adjustmentDraft && !refundInReview;
      const canFeedback = ["Delivered", "Completed"].includes(order.status);
      const remaining = modificationRemainingMs(order);
      const alreadySubmittedFeedback = feedbackRecords.some(feedback =>
        String(feedback.orderId) === String(order.id) &&
        feedback.owner?.toLowerCase() === currentUser?.email?.toLowerCase()
      );
      const feedback = canFeedback && order.owner === currentUser?.email
        ? alreadySubmittedFeedback
          ? '<div class="meta">Feedback submitted for this order. Thank you.</div>'
          : `<div class="formrow"><select class="field" id="rating-${order.id}" aria-label="Food rating"><option value="5">★★★★★</option><option value="4">★★★★</option><option value="3">★★★</option><option value="2">★★</option><option value="1">★</option></select><input class="field" id="feedback-${order.id}" placeholder="Share food feedback"><button class="secondary" onclick="submitFoodFeedback('${order.id}')">Send feedback</button></div>`
        : "";
      const editAction = canEdit
        ? `<button class="secondary" onclick="editFoodOrder('${order.id}')">Update order</button><span class="meta" id="food-edit-time-${order.id}">Modification window: ${formatRemainingTime(remaining)} remaining</span>`
        : !["Pending", "Confirmed"].includes(order.status)
          ? `<div class="meta">Order updates are unavailable after preparation begins (${order.status}).</div>`
          : remaining <= 0
            ? `<div class="meta" id="food-edit-time-${order.id}">The 10-minute modification window has expired. Your order can no longer be modified.</div>`
            : order.adjustmentDraft
              ? `<div class="meta">Resolve the additional payment before making another order change.</div>`
              : refundInReview
                ? `<div class="meta">Resolve the existing refund request before making another order change.</div>`
            : `<div class="meta">Only the customer who placed this order can modify it.</div>`;
      const pendingAdjustment = order.adjustmentDraft
        ? `<div class="notice show">Additional payment ${order.adjustmentDraft.paymentStatus || "Required"} · ${money(order.adjustmentDraft.amountDue)}. The original paid order is unchanged until this adjustment succeeds.${canModifyFoodOrder(order) ? `<button class="secondary" onclick="resumeFoodAdjustment('${order.id}')">Pay additional amount</button>` : `<div>${order.status === "Preparing" ? "Preparation has started; the adjustment cannot be completed." : "The 10-minute modification window has expired. Your order can no longer be modified."}</div>`}</div>`
        : "";
      const refundStatus = order.refundStatus
        ? `<div class="meta">Refund adjustment: ${order.refundStatus} · simulated</div>`
        : "";
      return `<div class="listitem"><strong>Food order ${order.id}</strong> <span class="status ${order.status === "Cancelled" ? "failed" : ""}">${order.status}</span><div class="meta">${(order.items || []).map(item => `${orderedFoodName(item)} × ${item.qty || item.quantity || 1}`).join(", ")} · ${money(orderAmount(order))}</div><div class="meta">${order.date || order.orderDate || ""}</div>${pendingAdjustment}${refundStatus}${order.paymentRecord || paymentRecords.some(payment => payment.referenceId === order.id && payment.status === "Success") ? `<button class="secondary" onclick="viewFoodReceipt('${order.id}')">View receipt / adjustments</button>` : ""}${editAction}${canCancel ? `<button class="secondary" onclick="cancelFoodOrder('${order.id}')">Cancel order</button>` : ""}${feedback}<div id="food-edit-${order.id}"></div><div id="food-receipt-${order.id}"></div></div>`;
    }).join("") : '<div class="empty">No food orders yet.</div>';
    const history = document.getElementById("customerPaymentHistory");
    const customerPayments = paymentRecords.filter(payment =>
      payment.owner === currentUser?.email
    );
    history.innerHTML = customerPayments.length ? customerPayments.map(payment => {
      const alreadyPaid = paymentRecords.some(record =>
        record.referenceId === payment.referenceId &&
        record.kind === payment.kind &&
        record.status === "Success"
      );
      const statusCheck = payment.status === "Pending"
        ? `<button class="secondary" onclick="checkPaymentStatus('${payment.paymentID}')">Check status</button>`
        : "";
      const retryAction = payment.status !== "Success" && !alreadyPaid &&
        ["booking", "food"].includes(payment.kind) && payment.checkoutDetails
        ? `<button class="secondary" onclick="retryPayment('${payment.paymentID}')">Retry payment</button>`
        : "";
      return `<div class="listitem"><b>${payment.status === "Success" ? "Payment Successful" : payment.status === "Pending" ? "Payment Pending" : "Payment Failed"}</b> · ${payment.kind || "Transaction"} · ${money(payment.amount)}<div class="meta">${payment.methodName || payment.paymentMethod || "Payment method"} · ${payment.referenceId || ""} · ${payment.attemptedAt || ""}${payment.refundStatus ? ` · Refund ${payment.refundStatus}` : ""}</div>${payment.receipt ? `<div class="meta">Receipt ${payment.receipt.receiptNo}</div>` : ""}${statusCheck}${retryAction}</div>`;
    }).join("") : '<div class="empty">No payment attempts yet.</div>';
  }

  function checkPaymentStatusIntegrated(paymentID) {
    const storedPayments = readList("rtPayments");
    const payment = storedPayments.find(record => record.paymentID === paymentID);
    if (currentUser?.role !== "Customer" || payment?.owner !== currentUser.email) {
      notify("Only the customer who made this payment can check its status.");
      return;
    }
    paymentRecords = storedPayments;
    renderHistoryIntegrated();
    notify(payment.status === "Pending"
      ? "The latest saved gateway status is still Pending. No booking or order is confirmed; retry payment to make a new simulated attempt."
      : `Latest saved payment status: ${payment.status}.`);
  }

  function retryPaymentIntegrated(paymentID) {
    const payment = paymentRecords.find(record => record.paymentID === paymentID);
    if (currentUser?.role !== "Customer" || payment?.owner !== currentUser.email) {
      notify("Only the customer who made this payment can retry it.");
      return;
    }
    if (!payment || payment.status === "Success" ||
        !["booking", "food"].includes(payment.kind) || !payment.checkoutDetails) {
      notify("This payment cannot be retried.");
      return;
    }
    if (paymentRecords.some(record =>
      record.referenceId === payment.referenceId &&
      record.kind === payment.kind &&
      record.status === "Success"
    )) {
      notify("This checkout already has a successful payment; no duplicate payment was created.");
      renderHistoryIntegrated();
      return;
    }
    if (payment.kind === "booking") {
      const details = payment.checkoutDetails;
      selectedMovie = movies.find(movie => String(movie.id) === String(details.movieId));
      if (!selectedMovie || !Array.isArray(details.seats) || !details.seats.length) {
        notify("The saved booking details are unavailable; please start a new booking.");
        return;
      }
      selectedSeats = [...details.seats];
      document.getElementById("bookingTheatre").value = details.theatre;
      document.getElementById("bookingDate").value = details.showDate || todayDate();
      document.getElementById("bookingTime").value = details.time;
      renderSeatsIntegrated();
      showPageIntegrated("seats");
      openPaymentIntegrated("booking", payment.amount, {
        referenceId: payment.referenceId,
        bookingDetails: details
      });
      return;
    }
    openPaymentIntegrated("food", payment.amount, {
      referenceId: payment.referenceId,
      foodDetails: payment.checkoutDetails,
      clearCartOnSuccess: false
    });
  }

  function updateFoodModificationTimers() {
    let expiredVisibleOrder = false;
    orders.forEach(order => {
      const remaining = modificationRemainingMs(order);
      const label = document.getElementById(`food-edit-time-${order.id}`);
      if (remaining > 0 && label && canModifyFoodOrder(order)) {
        label.textContent = `Modification window: ${formatRemainingTime(remaining)} remaining`;
      } else if (remaining <= 0 && ["Pending", "Confirmed"].includes(order.status) &&
          label && !label.textContent.includes("10-minute modification window has expired")) {
        expiredVisibleOrder = true;
      }
      const editorCountdown = document.getElementById(`food-edit-countdown-${order.id}`);
      if (editorCountdown && remaining > 0 && canModifyFoodOrder(order)) {
        editorCountdown.textContent = formatRemainingTime(remaining);
      } else if (editorCountdown && remaining <= 0) {
        expiredVisibleOrder = true;
      }
    });
    if (expiredVisibleOrder) renderHistoryIntegrated();
  }

  function processPaymentIntegrated() {
    if (!activePayment) return;
    if (currentUser?.role !== "Customer") {
      closePaymentIntegrated();
      notify("Only a signed-in Customer can submit a payment.");
      setAuthModeIntegrated("login");
      showPageIntegrated("account");
      return;
    }
    if (activePayment.kind === "food-adjustment") {
      const order = orders.find(item => item.id === activePayment.orderId);
      if (!order?.adjustmentDraft || !canModifyFoodOrder(order)) {
        closePaymentIntegrated();
        notify("The food order can no longer be modified; no additional payment was taken.");
        return;
      }
    }
    let reservedShow = null;
    if (activePayment.kind === "booking") {
      reservedShow = reserveSeatsForPayment();
      if (!reservedShow) {
        bookings = readList("rtBookings");
        closePaymentIntegrated();
        renderSeatsIntegrated();
        notify("One or more selected seats became unavailable. Choose seats again.");
        return;
      }
      activePayment.reservedShow = reservedShow;
    }
    const method = document.getElementById("paymentMethod").value;
    const selectedOutcome = nextPaymentTestOutcome;
    nextPaymentTestOutcome = null;
    const referenceId = activePayment.referenceId || (
      activePayment.kind === "booking" ? `RT${Date.now().toString().slice(-7)}` :
        activePayment.kind === "food-adjustment" ? activePayment.orderId :
          `FD${Date.now().toString().slice(-7)}`
    );
    activePayment.referenceId = referenceId;
    const priorSuccessfulPayment = paymentRecords.find(record =>
      record.referenceId === referenceId && record.kind === activePayment.kind &&
      record.status === "Success"
    );
    if (priorSuccessfulPayment) {
      closePaymentIntegrated();
      notify("This checkout already has a successful payment; no duplicate payment or booking was created.");
      return;
    }
    const checkoutDetails = activePayment.kind === "booking"
      ? activePayment.bookingDetails || {
          movieId: selectedMovie?.id,
          seats: [...selectedSeats],
          theatre: document.getElementById("bookingTheatre").value,
          showDate: document.getElementById("bookingDate").value,
          time: document.getElementById("bookingTime").value
        }
      : activePayment.kind === "food"
        ? activePayment.foodDetails || {
            items: cart.map(item => ({
              id: item.id,
              name: item.name,
              price: item.price,
              qty: item.qty,
              customization: item.customization
            })),
            coupon: currentCoupon ? "MOVIE10" : ""
          }
        : {};
    const payment = makePayment(
      method,
      activePayment.amount,
      selectedOutcome,
      referenceId,
      activePayment.kind,
      checkoutDetails
    );
    if (payment.status !== "Success") {
      if (activePayment.kind === "food-adjustment") {
        const order = orders.find(item => item.id === activePayment.orderId);
        if (order?.adjustmentDraft) {
          order.adjustmentDraft.paymentStatus = payment.status;
          order.adjustmentDraft.paymentAttempts = [
            ...(order.adjustmentDraft.paymentAttempts || []),
            payment.paymentID
          ];
          persistOrders();
          renderHistoryIntegrated();
        }
      }
      const resultText = payment.status === "Pending" ? "Payment Pending" : "Payment Failed";
      const detailMessage = activePayment.kind === "food-adjustment"
        ? payment.status === "Pending"
          ? "The adjustment remains pending; your original paid food order is unchanged."
          : "The adjustment failed; your original paid food order is unchanged. You can retry."
        : payment.status === "Pending"
          ? "The simulated gateway has not confirmed payment. No booking, food order, paid receipt, or ticket was created."
          : "The simulated gateway declined this attempt. No booking, food order, paid receipt, or ticket was created. You can retry.";
      document.getElementById("paymentMessage").textContent =
        `${resultText}. ${detailMessage}`;
      document.getElementById("paymentMessage").classList.add("show");
      document.querySelector("#paymentModal .primary").textContent = "Retry payment";
      notify(`${resultText} — no order or booking confirmed.`);
      return;
    }

    if (activePayment.kind === "food-adjustment") {
      const order = orders.find(item => item.id === activePayment.orderId);
      const draft = order?.adjustmentDraft;
      if (!order || !draft || draft.paymentStatus === "Committed") {
        closePaymentIntegrated();
        notify("This order adjustment is no longer available; no additional order changes were applied.");
        return;
      }
      if (payment.amount !== finiteAmount(draft.amountDue)) {
        closePaymentIntegrated();
        notify("The payment amount does not match the pending order adjustment. The order was not changed.");
        return;
      }
      order.items = draft.items;
      order.subtotal = draft.subtotal;
      order.discount = draft.discount;
      order.coupon = draft.coupon;
      order.totalAmount = draft.updatedTotal;
      order.total = draft.updatedTotal;
      order.adjustmentPayments = [
        ...(order.adjustmentPayments || []),
        { paymentID: payment.paymentID, amount: payment.amount, receipt: payment.receipt, date: payment.attemptedAt }
      ];
      order.adjustmentDraft = null;
      persistOrders();
      closePaymentIntegrated();
      renderHistoryIntegrated();
      renderManageIntegrated();
      notify(`Payment Successful. The food-order update was saved. Additional payment ${money(payment.amount)} was simulated; no money was transferred.`);
      showPageIntegrated("bookings");
      return;
    }

    if (activePayment.kind === "booking") {
      const details = payment.checkoutDetails;
      const movie = movies.find(item => String(item.id) === String(details.movieId));
      if (!movie || !Array.isArray(details.seats) || !details.seats.length) {
        closePaymentIntegrated();
        notify("The booking details are unavailable; payment was successful but no booking was created. Contact the demo administrator.");
        return;
      }
      const theatreName = details.theatre;
      const time = details.time;
      const showDate = details.showDate || todayDate();
      const show = activePayment.reservedShow || buildShow(movie, theatreName, showDate, time);
      selectedMovie = movie;
      selectedSeats = [...details.seats];
      const customer = new OOAD.Customer(
        currentUser?.email || "demo-customer",
        currentUser?.name || "Demo Customer",
        currentUser?.phone || ""
      );
      const ticketModels = details.seats.map((seat, index) =>
        new OOAD.Ticket(`T-${referenceId}-${index + 1}`, seat, null, show.ticketPrice)
      );
      const booking = new OOAD.Booking(
        referenceId,
        new Date().toLocaleString(),
        activePayment.amount,
        "Pending",
        {
          id: referenceId,
          movie: movie.title,
          movieId: movie.id,
          showId: show.showId,
          showDate,
          seats: [...details.seats],
          theatre: theatreName,
          time,
          payment: `Simulated ${method} payment successful`,
          paymentMethod: method,
          date: new Date().toLocaleString(),
          owner: currentUser?.email || "demo-customer",
          customer,
          show,
          ticket: ticketModels,
          bookingSummary: new OOAD.GenerateSummary(`S-${referenceId}`),
          paymentRecord: payment
        }
      );
      new OOAD.BookingManager(new OOAD.BookingService(movies)).confirmBooking(booking);
      booking.paymentRecord = payment;
      ticketModels.forEach(ticket => {
        ticket.booking = booking;
      });
      bookings.unshift(booking);
      persistBookings();
      selectedSeats = [];
      closePaymentIntegrated();
      notify("Payment Successful — booking confirmed and e-ticket created. This was simulated; no money was transferred.");
    } else {
      const order = new OOAD.FoodOrderer(referenceId, "Confirmed", activePayment.amount);
      const foodCustomer = new OOAD.FoodOrderCustomer(
        currentUser?.email || "demo-customer",
        currentUser?.name || "Demo Customer",
        currentUser?.phone || ""
      );
      foodCustomer.login();
      order.customer = foodCustomer;
      order.owner = currentUser?.email || "demo-customer";
      order.date = new Date().toLocaleString();
      order.createdAt = new Date().toISOString();
      order.originalPaymentAmount = activePayment.amount;
      order.adjustmentPayments = [];
      order.paymentMethod = method;
      order.paymentRecord = payment;
      const foodItems = payment.checkoutDetails.items || [];
      order.items = foodItems.map(item => new OOAD.OrderedFood(
        `${referenceId}-${item.id}`,
        item.qty,
        foods.find(food => String(food.id) === String(item.id))?.foodItem ||
          new OOAD.Snack(item.id, item.name, item.price, "Snack"),
        item.customization
      ));
      order.calculateTotal();
      order.totalAmount = activePayment.amount;
      order.total = activePayment.amount;
      order.coupon = payment.checkoutDetails.coupon || "";
      order.subtotal = foodItems.reduce((sum, item) => sum + item.price * item.qty, 0);
      orders.unshift(order);
      persistOrders();
      if (activePayment.clearCartOnSuccess !== false && activePayment.kind === "food") {
        cart = [];
        currentCoupon = 0;
        document.getElementById("coupon").value = "";
        renderCart();
      }
      closePaymentIntegrated();
      notify("Payment Successful — food order placed. This was simulated; no money was transferred.");
    }
    renderHistoryIntegrated();
    if (document.getElementById("manage").classList.contains("active")) renderManageIntegrated();
    showPage("bookings");
  }

  function closePaymentIntegrated() {
    document.getElementById("paymentModal").style.display = "none";
    document.querySelector("#paymentModal .primary").textContent = "Pay now";
    activePayment = null;
    pendingPayment = null;
  }

  function renderFoodIntegrated() {
    const menuItems = foods.map(item => {
      const category = item.category === "combo" || item.id === 3 ? "combo" :
        [1, 2, 4].includes(item.id) ? "snack" :
          item.id === 5 ? "beverage" : "dessert";
      const modelType = category === "combo" ? OOAD.ComboMeal :
        category === "snack" ? OOAD.Snack :
          category === "beverage" ? OOAD.Beverage : OOAD.Dessert;
      const model = category === "combo"
        ? new OOAD.ComboMeal(item.id, item.price, [])
        : new modelType(item.id, item.name, item.price, category);
      return { ...item, model, category };
    });
    const menu = new OOAD.Menu("REELTIME-MENU", menuItems.map(item => item.model));
    const displayedItems = menu.displayMenu();
    document.getElementById("foodGrid").innerHTML = displayedItems.map((model, index) => {
      const item = menuItems[index];
      return `<article class="food"><div class="food-img" style="background-image:url('${item.img}')"></div><div class="food-info"><h3>${item.name}</h3><div class="meta">${item.desc}</div><div class="price" style="margin-top:5px">${money(item.price)}</div><label class="small muted">Size</label><select class="field" id="food-size-${item.id}"><option>Regular</option><option>Medium</option><option>Large</option></select>${item.category !== "beverage" ? `<label class="small"><input type="checkbox" id="food-cheese-${item.id}"> Extra cheese (+₹15)</label><br><label class="small"><input type="checkbox" id="food-sauce-${item.id}"> Extra sauce (+₹15)</label>` : ""}<button class="secondary" onclick="addFood(${item.id})">+ Add</button></div></article>`;
    }).join("");
    renderCartIntegrated();
  }

  function renderCartIntegrated() {
    const total = cart.reduce((sum, item) => sum + finiteAmount(item.price) * (Number(item.qty) || 1), 0);
    const discount = currentCoupon ? Math.round(total * 0.1) : 0;
    document.getElementById("foodTotal").textContent = money(total - discount);
    document.getElementById("cartItems").innerHTML = cart.length
      ? cart.map(item => `<div class="summary-line"><span>${item.name}${item.customization ? ` (${item.customization.size}${item.customization.extraCheese ? ", extra cheese" : ""}${item.customization.extraSauce ? ", extra sauce" : ""})` : ""} × ${item.qty}</span><span>${money(item.price * item.qty)} <button class="secondary" style="padding:3px 8px" onclick="removeFood(${item.id})">−</button></span></div>`).join("")
      : '<div class="muted">Your cart is empty.</div>';
    if (currentCoupon) {
      document.getElementById("cartItems").innerHTML +=
        `<p class="small" style="color:var(--green)">MOVIE10 applied · 10% off · Total after discount ${money(total - discount)}</p>`;
    }
  }

  function addFoodIntegrated(id) {
    const item = foods.find(food => food.id === id);
    if (!item) return;
    const size = document.getElementById(`food-size-${id}`)?.value || "Regular";
    const extraCheese = Boolean(document.getElementById(`food-cheese-${id}`)?.checked);
    const extraSauce = Boolean(document.getElementById(`food-sauce-${id}`)?.checked);
    const customization = new OOAD.CustomizeFood(size, extraCheese, extraSauce);
    const sizeSurcharge = size === "Large" ? 50 : size === "Medium" ? 30 : 0;
    const price = item.price + sizeSurcharge + (extraCheese ? 15 : 0) + (extraSauce ? 15 : 0);
    const foodModel = item.category === "combo" || id === 3
      ? new OOAD.ComboMeal(item.id, price, [])
      : id === 5
        ? new OOAD.Beverage(item.id, item.name, price, "Beverage")
        : id === 6
          ? new OOAD.Dessert(item.id, item.name, price, "Dessert")
          : new OOAD.Snack(item.id, item.name, price, "Snack");
    const match = cart.find(entry =>
      entry.id === id && entry.customization?.size === size &&
      entry.customization?.extraCheese === extraCheese &&
      entry.customization?.extraSauce === extraSauce
    );
    if (match) match.qty += 1;
    else cart.push({ ...item, price, qty: 1, customization, foodItem: foodModel });
    renderCartIntegrated();
  }

  function placeFoodOrderIntegrated() {
    if (!currentUser || currentUser.role !== "Customer") {
      if (currentUser) {
        notify("Log out and sign in with a Customer account to place a food order.");
      } else {
        pendingAuthAction = { type: "food" };
        notify("Log in as a Customer to place your food order. Your cart will be kept.");
        setAuthModeIntegrated("login");
        showPageIntegrated("account");
      }
      return;
    }
    if (!cart.length) {
      notify("Add food items before placing your order.");
      return;
    }
    const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
    const finalAmount = currentCoupon ? subtotal - Math.round(subtotal * 0.1) : subtotal;
    const foodDetails = {
      items: cart.map(item => ({
        id: item.id,
        name: item.name,
        price: item.price,
        qty: item.qty,
        customization: item.customization
      })),
      coupon: currentCoupon ? "MOVIE10" : ""
    };
    openPaymentIntegrated("food", finalAmount, { foodDetails, clearCartOnSuccess: true });
  }

  function cancelFoodOrder(id) {
    const order = orders.find(item => item.id === id);
    if (!order) return;
    if (currentUser?.role !== "Customer" || order.owner !== currentUser.email) {
      notify("Only the customer who placed this order can cancel it.");
      return;
    }
    const model = Object.assign(new OOAD.FoodOrderer(order.id, order.status, orderAmount(order)), order);
    if (!model.cancelOrder()) {
      notify("Food orders can only be cancelled before preparation begins.");
      return;
    }
    const payment = paymentRecords.find(item =>
      item.referenceId === order.id && item.status === "Success"
    ) || (order.paymentRecord?.status === "Success" ? order.paymentRecord : null);
    if (!payment) {
      notify("A food-order refund request requires a successful payment.");
      return;
    }
    order.status = model.status;
    const refund = new OOAD.Refund(`RF-${order.id}`, orderAmount(order));
    refund.requestRefund();
    refund.referenceId = order.id;
    refund.paymentId = payment.paymentID;
    refund.owner = currentUser.email;
    refund.kind = "food";
    refund.requestedAt = new Date().toLocaleString();
    refund.simulated = true;
    refundRecords.unshift(refund);
    payment.refundStatus = refund.status;
    persistRefunds();
    persistPayments();
    persistOrders();
    renderHistoryIntegrated();
    renderManageIntegrated();
    notify(`Food order ${id} cancelled.`);
  }

  function editFoodOrder(id) {
    const order = orders.find(item => item.id === id);
    if (!order || currentUser?.role !== "Customer" || order.owner !== currentUser.email) {
      notify("Only the customer who placed this order can update it.");
      return;
    }
    if (!canModifyFoodOrder(order)) {
      const expired = modificationRemainingMs(order) <= 0 &&
        ["Pending", "Confirmed"].includes(order.status);
      notify(expired
        ? "The 10-minute modification window has expired. Your order can no longer be modified."
        : `This order cannot be updated because preparation has started (${order.status}).`);
      renderHistoryIntegrated();
      return;
    }
    if (order.adjustmentDraft) {
      notify("Resolve the existing additional payment before creating another order update.");
      return;
    }
    if (refundRecords.some(refund =>
      refund.referenceId === id && ["Requested", "Approved"].includes(refund.status)
    )) {
      notify("Resolve the existing refund request before making another order change.");
      return;
    }
    foodEditRows[id] = (order.items || []).map(item => {
      const food = item.foodItem || {};
      const menuItem = foods.find(entry =>
        entry.name === (food.foodName || item.name)
      );
      return {
        itemId: String(food.foodId ?? food.comboId ?? menuItem?.id ?? ""),
        quantity: Number(item.quantity ?? item.qty) || 1,
        size: item.customization?.size || "Regular",
        extraCheese: Boolean(item.customization?.extraCheese),
        extraSauce: Boolean(item.customization?.extraSauce)
      };
    });
    const editor = document.getElementById(`food-edit-${id}`);
    editor.innerHTML = `<div class="panel"><h4>Update order ${id}</h4><p class="muted small">Modification window: <span id="food-edit-countdown-${id}">${formatRemainingTime(modificationRemainingMs(order))}</span> remaining. Additional payments and refunds are simulated.</p><div id="food-edit-rows-${id}"></div><button class="secondary" onclick="addFoodOrderEditItem('${id}')">Add food item</button><label class="small muted">Coupon code<input class="field" id="edit-coupon-${id}" value="${order.coupon || ""}" placeholder="Optional · MOVIE10"></label><button class="primary" onclick="saveFoodOrderUpdate('${id}')">Review and save changes</button></div>`;
    foodEditRows[id].forEach((row, index) => {
      document.getElementById(`food-edit-rows-${id}`).insertAdjacentHTML(
        "beforeend",
        renderFoodOrderEditRow(id, index, row)
      );
      syncFoodOrderEditRow(id, index);
    });
  }

  function renderFoodOrderEditRow(orderId, index, initial = {}) {
    const options = foods.map(item =>
      `<option value="${item.id}" ${String(item.id) === String(initial.itemId) ? "selected" : ""}>${item.name} · ${money(item.price)}</option>`
    ).join("");
    return `<div class="listitem" id="food-edit-row-${orderId}-${index}"><label class="small muted">Food item<select class="field" id="edit-item-${orderId}-${index}" onchange="syncFoodOrderEditRow('${orderId}',${index})">${options}</select></label><div class="formrow"><label class="small muted">Quantity (0 removes item)<input class="field" id="edit-qty-${orderId}-${index}" type="number" min="0" max="99" value="${initial.quantity ?? 1}"></label><label class="small muted">Size<select class="field" id="edit-size-${orderId}-${index}"><option ${initial.size === "Regular" || !initial.size ? "selected" : ""}>Regular</option><option ${initial.size === "Medium" ? "selected" : ""}>Medium</option><option ${initial.size === "Large" ? "selected" : ""}>Large</option></select></label></div><div id="edit-custom-${orderId}-${index}"><label class="small"><input type="checkbox" id="edit-cheese-${orderId}-${index}" ${initial.extraCheese ? "checked" : ""}> Extra cheese (+₹15)</label> <label class="small"><input type="checkbox" id="edit-sauce-${orderId}-${index}" ${initial.extraSauce ? "checked" : ""}> Extra sauce (+₹15)</label></div></div>`;
  }

  function syncFoodOrderEditRow(orderId, index) {
    const itemId = document.getElementById(`edit-item-${orderId}-${index}`)?.value;
    const item = foods.find(food => String(food.id) === String(itemId));
    const customFields = document.getElementById(`edit-custom-${orderId}-${index}`);
    if (customFields) customFields.hidden = item?.category === "beverage" || item?.id === 5;
  }

  function addFoodOrderEditItem(id) {
    const order = orders.find(item => item.id === id);
    if (!order || order.owner !== currentUser?.email || !canModifyFoodOrder(order)) {
      notify("The order is no longer eligible for changes.");
      renderHistoryIntegrated();
      return;
    }
    const index = foodEditRows[id]?.length || 0;
    foodEditRows[id] ||= [];
    foodEditRows[id].push({ itemId: String(foods[0]?.id ?? ""), quantity: 1, size: "Regular" });
    document.getElementById(`food-edit-rows-${id}`).insertAdjacentHTML(
      "beforeend",
      renderFoodOrderEditRow(id, index, foodEditRows[id][index])
    );
    syncFoodOrderEditRow(id, index);
  }

  function saveFoodOrderUpdate(id) {
    const order = orders.find(item => item.id === id);
    if (!order || currentUser?.role !== "Customer" || order.owner !== currentUser.email) {
      notify("Only the customer who placed this order can update it.");
      return;
    }
    if (!canModifyFoodOrder(order)) {
      const expired = modificationRemainingMs(order) <= 0 &&
        ["Pending", "Confirmed"].includes(order.status);
      notify(expired
        ? "The 10-minute modification window has expired. Your order can no longer be modified."
        : `This order cannot be updated because preparation has started (${order.status}).`);
      renderHistoryIntegrated();
      return;
    }
    if (order.adjustmentDraft) {
      notify("Resolve the existing additional payment before creating another order update.");
      return;
    }
    if (refundRecords.some(refund =>
      refund.referenceId === id && ["Requested", "Approved"].includes(refund.status)
    )) {
      notify("Resolve the existing refund request before making another order change.");
      return;
    }
    const coupon = document.getElementById(`edit-coupon-${id}`).value.trim().toUpperCase();
    if (coupon && coupon !== "MOVIE10") {
      notify("That coupon is not valid. Use MOVIE10 or clear the coupon field.");
      return;
    }
    const updatedItems = [];
    for (let index = 0; index < (foodEditRows[id] || []).length; index += 1) {
      const quantity = Number(document.getElementById(`edit-qty-${id}-${index}`).value);
      if (!Number.isInteger(quantity) || quantity < 0 || quantity > 99) {
        notify("Enter a whole-number quantity from 0 to 99.");
        return;
      }
      if (!quantity) continue;
      const itemId = document.getElementById(`edit-item-${id}-${index}`).value;
      const menuItem = foods.find(entry => String(entry.id) === String(itemId));
      if (!menuItem) {
        notify("Choose a valid food item for every non-empty order row.");
        return;
      }
      const size = document.getElementById(`edit-size-${id}-${index}`).value;
      const beverage = menuItem.category === "beverage" || menuItem.id === 5;
      const extraCheese = !beverage && Boolean(document.getElementById(`edit-cheese-${id}-${index}`)?.checked);
      const extraSauce = !beverage && Boolean(document.getElementById(`edit-sauce-${id}-${index}`)?.checked);
      const unitPrice = finiteAmount(menuItem.price) +
        (size === "Large" ? 50 : size === "Medium" ? 30 : 0) +
        (extraCheese ? 15 : 0) + (extraSauce ? 15 : 0);
      const category = menuItem.category || (
        menuItem.id === 3 ? "combo" : beverage ? "beverage" : menuItem.id === 6 ? "dessert" : "snack"
      );
      const foodModel = category === "combo" || menuItem.id === 3
        ? new OOAD.ComboMeal(menuItem.id, unitPrice, [])
        : category === "beverage"
          ? new OOAD.Beverage(menuItem.id, menuItem.name, unitPrice, category)
          : category === "dessert"
            ? new OOAD.Dessert(menuItem.id, menuItem.name, unitPrice, category)
            : new OOAD.Snack(menuItem.id, menuItem.name, unitPrice, category);
      updatedItems.push(new OOAD.OrderedFood(
        `${id}-${updatedItems.length + 1}`,
        quantity,
        foodModel,
        new OOAD.CustomizeFood(size, extraCheese, extraSauce)
      ));
    }
    if (!updatedItems.length) {
      notify("Keep at least one food item in the order.");
      return;
    }
    const orderModel = new OOAD.FoodOrderer(order.id, order.status, 0);
    orderModel.items = updatedItems;
    const subtotal = orderModel.calculateTotal();
    const discount = coupon ? Math.round(subtotal * 0.1) : 0;
    const updatedTotal = subtotal - discount;
    const successfulPayment = paymentRecords.find(payment =>
      payment.referenceId === id && payment.status === "Success" &&
      ["food", "food-adjustment"].includes(payment.kind)
    ) || (order.paymentRecord?.status === "Success" ? order.paymentRecord : null);
    if (!successfulPayment) {
      notify("This order cannot be updated because no successful payment record is available.");
      return;
    }
    const difference = updatedTotal - netPaidForFoodOrder(id);
    if (difference > 0) {
      order.adjustmentDraft = {
        items: updatedItems,
        subtotal,
        discount,
        coupon,
        updatedTotal,
        amountDue: difference,
        paymentStatus: "Required",
        paymentAttempts: [],
        createdAt: new Date().toISOString()
      };
      persistOrders();
      openPaymentIntegrated("food-adjustment", difference, { orderId: id, referenceId: id });
      document.getElementById("paymentAmount").innerHTML =
        `<span>Additional amount for order ${id}</span><b class="price">${money(difference)}</b>`;
      document.getElementById("paymentMessage").textContent =
        `Original paid total: ${money(orderAmount(order))} · New order total after payment: ${money(updatedTotal)}.`;
      document.getElementById("paymentMessage").classList.add("show");
      return;
    }
    if (difference < 0) {
      const refundAmount = Math.abs(difference);
      if (!confirm(`The updated total is ${money(refundAmount)} lower. Submit a simulated refund request for the difference? Admin approval is required.`)) {
        notify("Order update cancelled; the original order remains unchanged.");
        return;
      }
      if (refundAmount > refundableBalance(id)) {
        notify("The requested refund exceeds the remaining amount paid for this order.");
        return;
      }
      const refund = new OOAD.Refund(`RF-${id}-ADJ-${Date.now()}`, refundAmount);
      refund.requestRefund();
      refund.referenceId = id;
      refund.orderId = id;
      refund.paymentId = successfulPayment.paymentID;
      refund.owner = currentUser.email;
      refund.kind = "food-adjustment";
      refund.requestedAt = new Date().toLocaleString();
      refund.simulated = true;
      refund.adjustmentStatus = "Requested";
      refundRecords.unshift(refund);
      successfulPayment.refundStatus = refund.status;
      order.refundStatus = refund.status;
    }
    order.items = updatedItems;
    order.subtotal = subtotal;
    order.discount = discount;
    order.coupon = coupon;
    order.totalAmount = updatedTotal;
    order.total = updatedTotal;
    order.lastUpdatedAt = new Date().toISOString();
    persistOrders();
    persistPayments();
    persistRefunds();
    renderHistoryIntegrated();
    if (document.getElementById("manage").classList.contains("active")) renderManageIntegrated();
    foodEditRows[id] = [];
    notify(difference < 0
      ? `Food order ${id} updated. Refund ${money(Math.abs(difference))} requested; it is not completed.`
      : `Food order ${id} updated successfully. Total remains ${money(updatedTotal)}.`);
  }

  function resumeFoodAdjustment(id) {
    const order = orders.find(item => item.id === id);
    const draft = order?.adjustmentDraft;
    if (!order || !draft || currentUser?.role !== "Customer" || order.owner !== currentUser.email) {
      notify("No payable order adjustment is available.");
      return;
    }
    if (!canModifyFoodOrder(order)) {
      draft.paymentStatus = "Expired";
      persistOrders();
      renderHistoryIntegrated();
      notify(modificationRemainingMs(order) <= 0
        ? "The 10-minute modification window has expired. Your order can no longer be modified."
        : `This order cannot be updated because preparation has started (${order.status}).`);
      return;
    }
    openPaymentIntegrated("food-adjustment", finiteAmount(draft.amountDue), { orderId: id, referenceId: id });
    document.getElementById("paymentAmount").innerHTML =
      `<span>Additional amount for order ${id}</span><b class="price">${money(activePayment.amount)}</b>`;
    document.getElementById("paymentMessage").textContent =
      "The original paid order remains unchanged until this simulated adjustment succeeds.";
    document.getElementById("paymentMessage").classList.add("show");
  }

  function submitFoodFeedback(id) {
    const order = orders.find(item => item.id === id);
    const feedbackField = document.getElementById(`feedback-${id}`);
    const message = feedbackField?.value.trim() || "";
    if (currentUser?.role !== "Customer" || !order || order.owner !== currentUser.email ||
        !["Delivered", "Completed"].includes(order.status)) {
      notify("Food feedback is available only to the customer who placed a delivered or completed order.");
      return;
    }
    feedbackRecords = readList("rtFoodFeedback");
    if (feedbackRecords.some(feedback =>
      String(feedback.orderId) === String(id) &&
      feedback.owner?.toLowerCase() === currentUser.email.toLowerCase()
    )) {
      notify("Feedback has already been submitted for this food order.");
      renderHistoryIntegrated();
      return;
    }
    if (!message) {
      notify("Add a comment before submitting feedback.");
      return;
    }
    feedbackRecords.unshift({
      orderId: id,
      owner: currentUser.email,
      customerName: currentUser.name || "",
      rating: Number(document.getElementById(`rating-${id}`).value),
      comment: message,
      date: new Date().toISOString()
    });
    localStorage.setItem("rtFoodFeedback", JSON.stringify(feedbackRecords));
    notify("Thank you for your food-order feedback.");
    renderHistoryIntegrated();
  }

  function updateOrderIntegrated(id) {
    if (currentUser?.role !== "Theatre Manager") {
      notify("Sign in with the Theatre Manager demo account to update food orders.");
      return;
    }
    const order = orders.find(item => item.id === id);
    const statusControl = document.getElementById(`st-${id}`);
    if (!order || !statusControl) return;
    const manager = new OOAD.FoodTheatreManager(currentUser?.email || "demo-manager");
    const model = Object.assign(new OOAD.FoodOrderer(order.id, order.status, orderAmount(order)), order);
    const nextStatus = statusControl.value;
    if (order.status === "Cancelled" || order.status === "Completed") {
      notify("This food order is already closed and cannot be updated.");
      return;
    }
    if (!manager.updateOrder(model, nextStatus)) {
      notify(`Invalid food-order status change: ${order.status} → ${nextStatus}.`);
      return;
    }
    order.status = model.status;
    persistOrders();
    renderManageIntegrated();
    renderHistoryIntegrated();
    notify(`Food order ${id} updated to ${order.status}.`);
  }

  function cancelBookingIntegrated(id) {
    const booking = bookings.find(item => item.id === id);
    if (currentUser?.role !== "Customer" || !booking || booking.owner !== currentUser.email) {
      notify("Only the customer who owns this booking can request cancellation.");
      return;
    }
    if (!booking || booking.status !== "Confirmed") {
      notify("This booking cannot be cancelled again.");
      return;
    }
    if (!confirm(`Send cancellation request to Admin for booking ${booking.id}?`)) return;
    booking.status = "Cancellation requested";
    persistBookings();
    renderHistoryIntegrated();
    notify("Cancellation request sent to Admin for review.");
  }

  function requestBookingRefund(id) {
    const booking = bookings.find(item => item.id === id);
    if (currentUser?.role !== "Customer" || !booking || booking.owner !== currentUser.email) {
      notify("Only the customer who owns this booking can request a refund.");
      return;
    }
    const payment = paymentRecords.find(item =>
      item.referenceId === booking.id && item.status === "Success"
    ) || (booking.paymentRecord?.status === "Success" ? booking.paymentRecord : null);
    if (!["Cancellation requested", "Cancelled"].includes(booking.status) || !payment) {
      notify("A refund can only be requested after cancellation was submitted or approved, and only when payment succeeded.");
      return;
    }
    if (refundRecords.some(item =>
      item.kind === "booking" && (item.referenceId === booking.id || item.paymentId === payment.paymentID)
    )) {
      notify("A refund request already exists for this booking/payment.");
      return;
    }
    if (!confirm(`Submit a simulated refund request for booking ${booking.id}?`)) return;
    const refund = new OOAD.Refund(`RF-${booking.id}`, bookingAmount(booking));
    refund.requestRefund();
    refund.referenceId = booking.id;
    refund.bookingId = booking.id;
    refund.paymentId = payment.paymentID;
    refund.owner = currentUser.email;
    refund.kind = "booking";
    refund.requestedAt = new Date().toLocaleString();
    refund.simulated = true;
    refundRecords.unshift(refund);
    booking.refundStatus = refund.status;
    if (booking.paymentRecord) booking.paymentRecord.refundStatus = refund.status;
    payment.refundStatus = refund.status;
    persistRefunds();
    persistPayments();
    persistBookings();
    renderHistoryIntegrated();
    renderManageIntegrated();
    notify("Simulated refund request submitted to Admin.");
  }

  function decideCancellationIntegrated(id, decision) {
    const booking = bookings.find(item => item.id === id);
    if (!booking || booking.status !== "Cancellation requested") return;
    if (decision === "approve") {
      const bookingModel = Object.assign(
        new OOAD.Booking(booking.id, booking.date, bookingAmount(booking), booking.status, booking),
        booking
      );
      bookingModel.cancelBooking();
      booking.status = bookingModel.bookingStatus;
    } else {
      booking.status = "Cancellation rejected";
    }
    persistBookings();
    renderManageIntegrated();
    notify(decision === "approve"
      ? "Cancellation approved. The customer must submit a separate refund request before any refund can be processed."
      : "Cancellation request rejected.");
  }

  function ticketIntegrated(id) {
    const booking = bookings.find(item => item.id === id);
    if (currentUser?.role !== "Customer" || !booking || booking.owner !== currentUser.email) {
      notify("Only the customer who owns this booking can view its e-ticket.");
      return;
    }
    const payment = paymentRecords.find(item =>
      item.referenceId === id && item.status === "Success"
    ) || (booking.paymentRecord?.status === "Success" ? booking.paymentRecord : null);
    if (booking.status !== "Confirmed" || !payment) {
      notify("A paid e-ticket is available only for a confirmed booking with successful payment.");
      return;
    }
    const container = document.getElementById(`ticket-${id}`);
    const summary = new OOAD.GenerateSummary(`S-${id}`).generateETicket({
      bookingId: booking.id,
      totalAmount: bookingAmount(booking),
      payment: booking.payment || booking.status
    });
    const tickets = (booking.seats || []).map((seat, index) =>
      new OOAD.Ticket(`T-${id}-${index + 1}`, seat, booking, bookingAmount(booking)).downloadTicket()
    );
    const receipt = payment?.receipt
      ? new OOAD.Receipt(payment.receipt.receiptNo, payment.receipt.date, payment.receipt.amount).viewReceipt()
      : null;
    container.innerHTML = `<div class="panel" style="margin-top:12px"><div class="eyebrow">Electronic ticket · simulated payment</div><h3>${booking.movie}</h3><p>${booking.theatre} · ${bookingShowDate(booking)} · ${booking.time}</p><p>Seats: ${(booking.seats || []).join(", ")} · Booking ID: ${booking.id}</p><p>Ticket IDs: ${tickets.map(ticket => ticket.ticketId).join(", ")}</p><p>Total paid: <b>${money(summary.totalAmount)}</b></p>${receipt ? `<p>Receipt ${receipt.receiptNo} · ${receipt.date}</p>` : ""}<button class="secondary" onclick="window.print()">Print ticket</button></div>`;
  }

  function viewFoodReceipt(id) {
    const order = orders.find(item => item.id === id);
    if (currentUser?.role !== "Customer" || !order || order.owner !== currentUser.email) {
      notify("Only the customer who placed this order can view its receipt.");
      return;
    }
    const successfulPayments = paymentRecords.filter(item =>
      item.referenceId === id && item.status === "Success" &&
      ["food", "food-adjustment"].includes(item.kind)
    );
    if (!order || !successfulPayments.length) {
      notify("A successful payment receipt is not available for this order.");
      return;
    }
    const originalPayment = successfulPayments.find(item => item.kind === "food") || successfulPayments[0];
    const originalReceipt = originalPayment.receipt
      ? new OOAD.Receipt(originalPayment.receipt.receiptNo, originalPayment.receipt.date, originalPayment.receipt.amount).viewReceipt()
      : null;
    const adjustments = paymentRecords.filter(item =>
      item.referenceId === id && item.kind === "food-adjustment"
    );
    const refundRows = refundRecords.filter(refund => refund.referenceId === id);
    const totalPaid = successfulPayments.reduce((sum, payment) => sum + finiteAmount(payment.amount), 0);
    const refundedAmount = refundRows
      .filter(refund => refund.status === "Refunded")
      .reduce((sum, refund) => sum + finiteAmount(refund.amount), 0);
    document.getElementById(`food-receipt-${id}`).innerHTML =
      `<div class="panel"><h4>Food order receipt · simulated</h4><p>Order ${id}</p><p>Original payment: <b>${money(originalPayment.amount)}</b>${originalReceipt ? ` · Receipt ${originalReceipt.receiptNo}` : ""}</p>${adjustments.map(payment => `<p>Additional payment attempt: <b>${money(payment.amount)}</b> · ${payment.status}${payment.receipt ? ` · Receipt ${payment.receipt.receiptNo}` : ""}</p>`).join("")}<p>Updated order total: <b>${money(orderAmount(order))}</b></p><p>Total successful simulated payments: <b>${money(totalPaid)}</b></p><p>Net paid after completed refunds: <b>${money(totalPaid - refundedAmount)}</b></p>${refundRows.map(refund => `<p>Refund adjustment: <b>${money(refund.amount)}</b> · ${refund.status} · not a real money transfer</p>`).join("")}${order.adjustmentDraft ? `<p>Unpaid adjustment: <b>${money(order.adjustmentDraft.amountDue)}</b> · ${order.adjustmentDraft.paymentStatus}</p>` : ""}<p class="muted small">Demo record only. No money was transferred.</p></div>`;
  }

  function processRefund(id) {
    if (currentUser?.role !== "Admin") {
      notify("Sign in with the Admin demo account to process refunds.");
      return;
    }
    const refund = refundRecords.find(item => item.refundID === id);
    const result = document.getElementById(`refund-result-${id}`)?.value;
    if (!refund) return;
    if (refund.status === "Refunded") {
      notify("This refund has already been processed.");
      return;
    }
    if (refund.status !== "Approved") {
      notify("A refund can only be processed after an eligible customer request has been approved.");
      return;
    }
    const payment = paymentRecords.find(item =>
      item.paymentID === refund.paymentId ||
      (item.referenceId === refund.referenceId && item.status === "Success")
    );
    if (!payment || payment.status !== "Success" ||
        finiteAmount(refund.amount) > refundableBalance(refund.referenceId, refund.refundID)) {
      notify("A successful payment record is required to process this simulated refund.");
      return;
    }
    if (result === "success") {
      const refundModel = Object.assign(new OOAD.Refund(refund.refundID, refund.amount), refund);
      refundModel.status = "Approved";
      refundModel.approveRefund();
      refund.status = "Refunded";
      refund.processedAt = new Date().toLocaleString();
      payment.refundStatus = "Refunded";
      payment.refundedAt = refund.processedAt;
      const booking = bookings.find(item => item.id === refund.referenceId);
      if (booking) {
        booking.refundStatus = "Refunded";
        if (booking.paymentRecord) booking.paymentRecord.refundStatus = "Refunded";
      }
      const foodOrder = orders.find(item => item.id === refund.referenceId);
      if (foodOrder) {
        foodOrder.refundStatus = "Refunded";
        if (foodOrder.paymentRecord) foodOrder.paymentRecord.refundStatus = "Refunded";
      }
    } else {
      refund.lastProcessingAttempt = "Failed";
      refund.lastAttemptAt = new Date().toLocaleString();
    }
    persistRefunds();
    persistPayments();
    persistBookings();
    persistOrders();
    renderManageIntegrated();
    renderHistoryIntegrated();
    notify(result === "success"
      ? "Simulated refund succeeded. No money was transferred."
      : "Simulated refund processing failed; the approved request remains available to retry.");
  }

  function decideRefund(id, decision) {
    if (currentUser?.role !== "Admin") {
      notify("Sign in with the Admin demo account to review refund requests.");
      return;
    }
    const refund = refundRecords.find(item => item.refundID === id);
    if (!refund || refund.status !== "Requested") {
      notify("Only a submitted refund request can be approved or rejected.");
      return;
    }
    const payment = paymentRecords.find(item =>
      item.paymentID === refund.paymentId ||
      (item.referenceId === refund.referenceId && item.status === "Success")
    );
    if (!payment || payment.status !== "Success" ||
        finiteAmount(refund.amount) > refundableBalance(refund.referenceId, refund.refundID)) {
      notify("This request has no successful payment and cannot be approved.");
      return;
    }
    const refundModel = Object.assign(new OOAD.Refund(refund.refundID, refund.amount), refund);
    if (decision === "approve") {
      refundModel.approveRefund();
      refund.status = refundModel.status;
    } else if (decision === "reject") {
      refundModel.rejectRefund();
      refund.status = refundModel.status;
    } else {
      return;
    }
    refund.reviewedAt = new Date().toLocaleString();
    refund.reviewedBy = currentUser.email;
    payment.refundStatus = refund.status;
    const booking = bookings.find(item => item.id === refund.referenceId);
    if (booking) {
      booking.refundStatus = refund.status;
      if (booking.paymentRecord) booking.paymentRecord.refundStatus = refund.status;
    }
    const foodOrder = orders.find(item => item.id === refund.referenceId);
    if (foodOrder) {
      foodOrder.refundStatus = refund.status;
      if (foodOrder.paymentRecord) foodOrder.paymentRecord.refundStatus = refund.status;
    }
    persistRefunds();
    persistPayments();
    persistBookings();
    persistOrders();
    renderManageIntegrated();
    renderHistoryIntegrated();
    notify(refund.status === "Approved"
      ? "Refund request approved. Admin may now run simulated processing."
      : "Refund request rejected.");
  }

  function generatePaymentReport() {
    if (currentUser?.role !== "Admin") {
      notify("Sign in with the Admin demo account to generate payment reports.");
      return;
    }
    const report = new OOAD.Admin("demo-admin").generatePaymentReport(paymentRecords);
    const refundTotal = refundRecords
      .filter(refund => ["Completed", "Refunded"].includes(refund.status))
      .reduce((sum, refund) => sum + finiteAmount(refund.amount), 0);
    const reportArea = document.getElementById("paymentReportResult");
    if (reportArea) {
      reportArea.innerHTML = `<div class="summary-line"><span>Transactions</span><b>${report.count}</b></div><div class="summary-line"><span>Successful payment total</span><b>${money(report.totalAmount)}</b></div><div class="summary-line"><span>Failed transactions</span><b>${report.payments.filter(payment => payment.status === "Failed").length}</b></div><div class="summary-line"><span>Completed refunds</span><b>${money(refundTotal)}</b></div>`;
    }
  }

  function setSchedule() {
    if (currentUser?.role !== "Theatre Manager") {
      notify("Sign in with the Theatre Manager demo account to manage show schedules.");
      return;
    }
    const movieId = document.getElementById("managerMovie")?.value;
    const theatre = document.getElementById("managerTheatre")?.value;
    const showDate = document.getElementById("managerScheduleDate")?.value;
    const time = document.getElementById("managerCustomTime")?.value.trim() ||
      document.getElementById("managerTime")?.value;
    const price = Number(document.getElementById("managerPrice")?.value);
    if (!movieId || !theatre || !showDate || showDate < todayDate() ||
        !time || !Number.isFinite(price) || price <= 0) {
      notify("Choose a movie, theatre, show date, showtime and valid ticket price.");
      return;
    }
    const movie = movies.find(item => String(item.id) === String(movieId));
    if (!movie) {
      notify("Choose a movie before saving the schedule.");
      return;
    }
    const show = buildShow(movie, theatre, showDate, time);
    const manager = new OOAD.TheatreManager(currentUser?.email || "demo-manager");
    manager.updateSchedule(show, time);
    manager.manageShows([show]);
    show.ticketPrice = price;
    schedules[keyForShow(movieId, theatre, showDate, time)] = {
      movieId,
      theatre,
      showDate,
      showTime: show.showTime,
      ticketPrice: price
    };
    persistSchedules();
    updateShowSelectors();
    notify("Show schedule and ticket price saved in this browser.");
    renderManageIntegrated();
  }

  function updateShowSelectors() {
    const timeOptions = [...new Set([...defaultTimes, ...Object.values(schedules).map(item => item.showTime)])];
    ["showtime", "bookingTime", "managerTime"].forEach(id => {
      const select = document.getElementById(id);
      if (!select) return;
      const previous = select.value;
      const prefix = id === "showtime" ? '<option>Choose showtime</option>' : "";
      select.innerHTML = prefix + timeOptions.map(time => `<option>${time}</option>`).join("");
      if ([...select.options].some(option => option.value === previous)) select.value = previous;
    });
  }

  function updateFoodMenu() {
    if (currentUser?.role !== "Theatre Manager") {
      notify("Sign in with the Theatre Manager demo account to manage the menu.");
      return;
    }
    const name = document.getElementById("managerFoodName")?.value.trim();
    const price = Number(document.getElementById("managerFoodPrice")?.value);
    const type = document.getElementById("managerFoodType")?.value || "Snack";
    if (!name || !Number.isFinite(price) || price <= 0) {
      notify("Enter a food name and a valid price.");
      return;
    }
    const id = Date.now();
    const modelType = type === "Beverage" ? OOAD.Beverage : type === "Dessert" ? OOAD.Dessert : OOAD.Snack;
    const model = new modelType(id, name, price, type);
    new OOAD.FoodTheatreManager(currentUser?.email || "demo-manager")
      .manageMenu(new OOAD.Menu("REELTIME-MENU", foods), [...foods, model]);
    foods.push({
      id,
      name,
      desc: `Added to ${type.toLowerCase()} menu`,
      price,
      img: "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=500&q=80",
      category: type
    });
    localStorage.setItem("rtFoodMenu", JSON.stringify(foods));
    renderFoodIntegrated();
    renderManageIntegrated();
    notify("Food menu item added.");
  }

  function addComboOffer() {
    if (currentUser?.role !== "Theatre Manager") {
      notify("Sign in with the Theatre Manager demo account to manage combo offers.");
      return;
    }
    const name = document.getElementById("managerComboName")?.value.trim();
    const price = Number(document.getElementById("managerComboPrice")?.value);
    if (!name || !Number.isFinite(price) || price <= 0) {
      notify("Enter a combo name and valid price.");
      return;
    }
    const combo = new OOAD.ComboMeal(Date.now(), price, []);
    foods.push({
      id: combo.comboId,
      name,
      desc: "Theatre manager combo offer",
      price: combo.comboPrice,
      img: "https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=500&q=80",
      category: "combo"
    });
    localStorage.setItem("rtFoodMenu", JSON.stringify(foods));
    renderFoodIntegrated();
    renderManageIntegrated();
    notify("Combo offer added.");
  }

  function updateSeatBlock() {
    if (currentUser?.role !== "Theatre Manager") {
      notify("Sign in with the Theatre Manager demo account to manage seat availability.");
      return;
    }
    const showKey = document.getElementById("seatManagerShow")?.value;
    const seatNo = document.getElementById("seatManagerNumber")?.value.trim().toUpperCase();
    const action = document.getElementById("seatManagerAction")?.value;
    if (!showKey || !/^[A-D][1-8]$/.test(seatNo || "")) {
      notify("Choose a show and enter a seat from A1 to D8.");
      return;
    }
    const seats = new Set(blockedSeats[showKey] || []);
    if (action === "block") seats.add(seatNo);
    else seats.delete(seatNo);
    blockedSeats[showKey] = [...seats];
    persistBlockedSeats();
    renderSeatsIntegrated();
    renderManageIntegrated();
    notify(action === "block" ? `${seatNo} marked unavailable.` : `${seatNo} made available.`);
  }

  function renderManageIntegrated() {
    const authenticatedRole = currentUser?.role || "Customer";
    const isAdmin = authenticatedRole === "Admin";
    const isManager = authenticatedRole === "Theatre Manager";
    if (!isAdmin && !isManager) {
      document.getElementById("manageTitle").textContent = "Management access";
      document.getElementById("manageEyebrow").textContent = "Restricted workspace";
      document.getElementById("manageLeftTitle").textContent = "Management tools";
      document.getElementById("manageRightTitle").textContent = "Access information";
      document.getElementById("roleNotice").textContent =
        "Sign in with the matching Admin or Theatre Manager demo account to access management. Browser-only checks are not production security.";
      document.getElementById("stats").innerHTML = "";
      document.getElementById("manageOrders").innerHTML =
        '<div class="empty">Sign in with an Admin or Theatre Manager demo account to access management.</div>';
      document.getElementById("quickActions").innerHTML = "";
      return;
    }
    const currentRole = isAdmin ? "Admin" : isManager ? "Theatre Manager" : "Customer";
    document.getElementById("roleSelect").value = currentRole;
    document.getElementById("roleNotice").textContent =
      currentUser ? `Signed in as ${currentUser.email}. Browser-only demo permissions; not production authentication.` :
        "Log in with the corresponding demo account to access management features.";
    document.getElementById("manageTitle").textContent = isAdmin ? "Admin dashboard · Payments & sales" : "Theatre Manager dashboard";
    document.getElementById("manageEyebrow").textContent = isAdmin ? "Admin operations" : "Theatre operations";
    document.getElementById("manageLeftTitle").textContent = isAdmin ? "Payment monitoring & refunds" : "Food-order queue";
    document.getElementById("manageRightTitle").textContent = isAdmin ? "Reports & catalogue" : "Schedules & menu";
    const today = new Date().toLocaleDateString();
    const todayBookings = bookings.filter(booking =>
      new Date(booking.date).toLocaleDateString() === today && booking.status === "Confirmed"
    );
    const todayOrders = orders.filter(order =>
      new Date(order.date || order.orderDate).toLocaleDateString() === today &&
      !["Cancelled"].includes(order.status)
    );
    const sales = todayBookings.reduce((sum, booking) => sum + bookingAmount(booking), 0) +
      todayOrders.reduce((sum, order) => sum + orderAmount(order), 0);
    document.getElementById("stats").innerHTML =
      `<div class="stat"><span class="muted small">All bookings</span><strong>${bookings.length}</strong></div>` +
      `<div class="stat"><span class="muted small">Food orders</span><strong>${orders.length}</strong></div>` +
      `<div class="stat"><span class="muted small">Today's demo sales</span><strong>${money(sales)}</strong></div>`;

    if (isAdmin) {
      feedbackRecords = readList("rtFoodFeedback");
      const adminModel = new OOAD.Admin("demo-admin");
      const reportPayments = adminModel.managePaymentRecords(paymentRecords);
      const failures = adminModel.monitorFailedTransactions(reportPayments);
      const cancellations = bookings.filter(booking => booking.status === "Cancellation requested");
      const storedUsers = readList("rtUsers");
      const feedbackHtml = feedbackRecords.length ? feedbackRecords.map(feedback => {
        const email = feedback.owner || feedback.email || "";
        const account = [...storedUsers, ...builtins].find(user =>
          user.email?.toLowerCase() === email.toLowerCase()
        );
        const customerName = feedback.customerName || account?.name || email || "Unknown customer";
        const foodOrderId = feedback.orderId || "";
        const bookingId = feedback.bookingId || (feedback.kind === "booking" ? feedback.referenceId : "");
        const relatedIds = [
          foodOrderId ? `Food order ${foodOrderId}` : "",
          bookingId ? `Booking ${bookingId}` : ""
        ].filter(Boolean).join(" · ");
        const date = feedback.date || feedback.submittedAt || "Date unavailable";
        const parsedDate = Date.parse(date);
        const displayDate = Number.isFinite(parsedDate) ? new Date(parsedDate).toLocaleString() : date;
        const text = feedback.comment || feedback.text || feedback.feedback || "";
        return `<div class="listitem"><b>${escapeHtml(customerName)}</b><div class="meta">Submitted ${escapeHtml(displayDate)}${relatedIds ? ` · ${escapeHtml(relatedIds)}` : ""}${feedback.rating ? ` · Rating ${escapeHtml(feedback.rating)}/5` : ""}</div><div>${escapeHtml(text)}</div></div>`;
      }).join("") : '<div class="empty">No customer feedback has been submitted yet.</div>';
      const paymentHtml = reportPayments.length ? reportPayments.map(payment =>
        `<div class="listitem"><b>${payment.paymentID}</b> · ${payment.kind || "Transaction"} · ${payment.status}<div class="meta">${payment.methodName || payment.paymentMethod || "Payment"} · ${money(payment.amount)} · ${payment.referenceId || ""}${payment.refundStatus ? ` · Refund ${payment.refundStatus}` : ""}</div></div>`
      ).join("") : '<div class="empty">No payment attempts recorded.</div>';
      const refundHtml = refundRecords.length ? refundRecords.map(refund => {
        const requestControls = refund.status === "Requested"
          ? `<button class="primary" onclick="decideRefund('${refund.refundID}','approve')">Approve request</button> <button class="secondary" onclick="decideRefund('${refund.refundID}','reject')">Reject request</button>`
          : refund.status === "Approved"
            ? `<label class="small muted">Simulated processing result</label><select class="field" id="refund-result-${refund.refundID}"><option value="success">Success</option><option value="failure">Failure</option></select><button class="secondary" onclick="processRefund('${refund.refundID}')">Process approved refund</button>`
            : "";
        return `<div class="listitem"><b>${refund.refundID}</b> · ${refund.status} · ${money(refund.amount)}<div class="meta">Customer request · ${refund.kind || "booking"} ${refund.referenceId || ""} · Payment ${refund.paymentId || ""} · Simulated only</div>${refund.lastProcessingAttempt ? `<div class="meta">Last processing attempt: ${refund.lastProcessingAttempt}</div>` : ""}${requestControls}</div>`;
      }).join("") : '<div class="empty">No refund requests.</div>';
      document.getElementById("manageOrders").innerHTML =
        `<h4>Cancellation requests</h4>${cancellations.length ? cancellations.map(booking =>
          `<div class="listitem"><b>${booking.id}</b> · ${booking.movie} · ${money(bookingAmount(booking))}<button class="primary" onclick="decideCancellation('${booking.id}','approve')">Approve cancellation</button> <button class="secondary" onclick="decideCancellation('${booking.id}','reject')">Reject cancellation</button><div class="meta">Cancellation approval does not create a refund request. The customer must request a refund separately.</div></div>`
        ).join("") : '<div class="empty">No pending cancellation requests.</div>'}` +
        `<h4>Payment records</h4>${paymentHtml}<h4>Failed transactions (${failures.length})</h4>` +
        (failures.length ? failures.map(payment => `<div class="listitem">${payment.paymentID} · ${money(payment.amount)} · ${payment.methodName || payment.paymentMethod}</div>`).join("") : '<div class="empty">No failed transactions.</div>') +
        `<h4>Refund requests</h4>${refundHtml}<h4>Customer Feedback</h4>${feedbackHtml}`;
      document.getElementById("quickActions").innerHTML =
        `<div class="summary-line"><span>Bookings today</span><b>${todayBookings.length}</b></div>` +
        `<div class="summary-line"><span>Food orders today</span><b>${todayOrders.length}</b></div>` +
        `<div class="summary-line"><span>Today's total sales</span><b class="price">${money(sales)}</b></div>` +
        `<button class="secondary" onclick="generatePaymentReport()">Generate payment report</button>` +
        `<div id="paymentReportResult" class="panel"></div><p class="muted small">All gateway and refund outcomes are simulations.</p>` +
        `<hr><h4>Movie catalogue</h4>${movies.map(movie => `<div class="listitem"><b>${movie.title}</b> · ${money(movie.price)} <button class="secondary" onclick="deleteMovieAdmin(${movie.id})">Delete movie</button></div>`).join("")}` +
        `<h4>Add movie</h4><div class="formrow"><input class="field" id="newMovieTitle" placeholder="Movie title"><input class="field" id="newMovieGenre" placeholder="Genre"></div><div class="formrow"><input class="field" id="newMovieRating" placeholder="Rating (e.g. U/A 13+)"><input class="field" id="newMovieDuration" placeholder="Duration (e.g. 2h 10m)"></div><div class="formrow"><input class="field" id="newMoviePrice" type="number" min="1" placeholder="Ticket price ₹"><input class="field" id="newMovieLocation" placeholder="Theatre / location"></div><button class="primary" onclick="addMovieAdmin()">Add movie</button>`;
    } else if (isManager) {
      const showDates = [...new Set([
        todayDate(),
        ...Object.values(schedules).map(entry => entry.showDate || todayDate()),
        ...bookings.map(booking => bookingShowDate(booking))
      ])];
      const showChoices = movies.flatMap(movie => theatreOptions.flatMap(theatre =>
        showDates.flatMap(date =>
          [...new Set([...defaultTimes, ...Object.values(schedules)
            .filter(entry => !entry.showDate || entry.showDate === date)
            .map(entry => entry.showTime)])].map(time => ({
            key: keyForShow(movie.id, theatre, date, time),
            label: `${movie.title} · ${theatre} · ${date} · ${time}`
          }))
        )
      ));
      document.getElementById("manageOrders").innerHTML = orders.length
        ? orders.map(order => `<div class="listitem"><b>${order.id}</b> · ${(order.items || []).map(item => `${orderedFoodName(item)} × ${item.qty || item.quantity || 1}`).join(", ")}<div class="meta">Total ${money(orderAmount(order))} · <span class="status">${order.status}</span></div><div class="formrow" style="margin-top:8px"><select class="field" id="st-${order.id}"><option ${order.status === "Confirmed" ? "selected" : ""}>Confirmed</option><option ${order.status === "Preparing" ? "selected" : ""}>Preparing</option><option ${order.status === "Ready for Pickup" ? "selected" : ""}>Ready for Pickup</option><option ${order.status === "Delivered" ? "selected" : ""}>Delivered</option><option ${order.status === "Completed" ? "selected" : ""}>Completed</option></select><button class="secondary" onclick="updateOrder('${order.id}')">Update status</button></div></div>`).join("")
        : '<div class="empty">No food orders yet.</div>';
      document.getElementById("quickActions").innerHTML =
        `<h4>Manage show schedule & seat price</h4><div class="formrow"><select class="field" id="managerMovie">${movies.map(movie => `<option value="${movie.id}">${movie.title}</option>`).join("")}</select><select class="field" id="managerTheatre">${theatreOptions.map(theatre => `<option>${theatre}</option>`).join("")}</select><input class="field" id="managerScheduleDate" type="date" min="${todayDate()}" value="${todayDate()}"></div>` +
        `<div class="formrow"><select class="field" id="managerTime">${defaultTimes.map(time => `<option>${time}</option>`).join("")}</select><input class="field" id="managerCustomTime" placeholder="Or add showtime (e.g. 11:00 AM)"><input class="field" id="managerPrice" type="number" min="1" placeholder="Ticket price ₹"></div><button class="secondary" onclick="setSchedule()">Save schedule and price</button><h4>Seat availability</h4><select class="field" id="seatManagerShow">${showChoices.map(choice => `<option value="${choice.key}">${choice.label}</option>`).join("")}</select><div class="formrow"><input class="field" id="seatManagerNumber" placeholder="Seat (A1-D8)"><select class="field" id="seatManagerAction"><option value="block">Mark unavailable</option><option value="release">Make available</option></select><button class="secondary" onclick="updateSeatBlock()">Update seat</button></div>` +
        `<h4>Food menu & combos</h4><div class="formrow"><input class="field" id="managerFoodName" placeholder="Menu item"><input class="field" id="managerFoodPrice" type="number" min="1" placeholder="Price ₹"></div><div class="formrow"><select class="field" id="managerFoodType"><option>Snack</option><option>Beverage</option><option>Dessert</option></select><button class="secondary" onclick="updateFoodMenu()">Add menu item</button></div><div class="formrow"><input class="field" id="managerComboName" placeholder="Combo offer"><input class="field" id="managerComboPrice" type="number" min="1" placeholder="Combo price ₹"><button class="secondary" onclick="addComboOffer()">Add combo</button></div><p class="muted small">Schedules, menu, and seat availability are saved in this browser demo.</p>`;
    } else {
      document.getElementById("manageOrders").innerHTML = '<div class="empty">Sign in as a Theatre Manager to manage food orders.</div>';
      document.getElementById("quickActions").innerHTML = '<div class="empty">Sign in as Admin or Theatre Manager to open management tools.</div>';
    }
  }

  function roleChangeGuard(event) {
    const roleSelect = document.getElementById("roleSelect");
    const allowedRole = currentUser?.role || "Customer";
    event?.stopImmediatePropagation();
    if (roleSelect.value !== allowedRole) {
      roleSelect.value = allowedRole;
      notify("Sign in with the matching demo account to access that role.");
      return;
    }
    applyRoleNavigation();
    if (allowedRole !== "Customer") showPage("manage");
    else showPage("home");
  }

  function setAuthModeIntegrated(mode) {
    const form = document.getElementById("authForm");
    const previousMode = form.dataset.mode;
    if (mode !== "forgot" || previousMode !== "forgot") {
      resetCode = "";
      resetEmail = "";
    }
    form.dataset.mode = mode;
    document.getElementById("accountHeading").textContent =
      mode === "login" ? "Login to continue" : mode === "register" ? "Create your account" :
        mode === "forgot" ? "Reset password" : "Simulated OTP login";
    document.getElementById("authSubmit").textContent =
      mode === "login" ? "Login" : mode === "register" ? "Create account" :
        mode === "forgot" ? "Reset password" : "Send simulated OTP";
    document.getElementById("registerFields").hidden = mode !== "register";
    document.getElementById("confirmField").hidden = mode !== "register";
    document.getElementById("passwordField").hidden = !["login", "register"].includes(mode);
    document.getElementById("authPassword").required = ["login", "register"].includes(mode);
    document.getElementById("authConfirm").required = mode === "register";
    const resetButton = document.getElementById("generateResetCode");
    resetButton.hidden = mode !== "forgot";
    const resetCodeMessage = document.getElementById("resetCodeMessage");
    if (!resetCode || mode !== "forgot") {
      resetCodeMessage.textContent = "";
      resetCodeMessage.classList.remove("show");
    }
    const submitButton = document.getElementById("authSubmit");
    submitButton.hidden = mode === "forgot" && !resetCode;
    let otpFields = document.getElementById("authOtpFields");
    if (!otpFields) {
      otpFields = document.createElement("div");
      otpFields.id = "authOtpFields";
      document.getElementById("passwordField").insertAdjacentElement("afterend", otpFields);
    }
    otpFields.innerHTML = "";
    if (mode === "otp") {
      otpFields.innerHTML = `<label class="small muted">Verification code</label><input class="field" id="loginOtp" inputmode="numeric" autocomplete="one-time-code" placeholder="Enter simulated code"><p class="muted small">OTP delivery and verification are simulated in this browser demo.</p>`;
      if (!otpLoginCode) document.getElementById("authSubmit").textContent = "Send simulated OTP";
    } else if (mode === "forgot") {
      if (!resetCode) {
        otpFields.innerHTML = '<p class="muted small">Generate a simulated verification code to continue.</p>';
      } else {
        otpFields.innerHTML = '<label class="small muted">Verification code</label><input class="field" id="resetOtp" inputmode="numeric" placeholder="Enter simulated code"><label class="small muted">New password</label><input class="field" id="resetPassword" type="password" minlength="8" placeholder="At least 8 characters"><label class="small muted">Confirm new password</label><input class="field" id="resetConfirm" type="password" minlength="8" placeholder="Repeat new password">';
      }
    }
    document.getElementById("authNotice").classList.remove("show");
  }

  function handleAuthIntegrated(event) {
    event.preventDefault();
    const mode = document.getElementById("authForm").dataset.mode || "login";
    const email = document.getElementById("authEmail").value.trim().toLowerCase();
    const password = document.getElementById("authPassword").value;
    if (mode === "register") {
      const name = document.getElementById("regName").value.trim();
      const phone = document.getElementById("regPhone").value.trim();
      const confirmation = document.getElementById("authConfirm").value;
      if (name.length < 2 || !/^[0-9]{10}$/.test(phone) || password.length < 8 || password !== confirmation) {
        authMessage("Enter a name, valid 10-digit phone, matching passwords, and at least 8 password characters.");
        return false;
      }
      if (users.some(user => user.email === email) || builtins.some(user => user.email === email)) {
        authMessage("An account with this email already exists.");
        return false;
      }
      users.push({ name, email, phone, password, role: "Customer" });
      persistUsers();
      authMessage("Registration successful. You can now log in.");
      setAuthModeIntegrated("login");
      document.getElementById("authEmail").value = email;
      return false;
    }
    if (mode === "otp") {
      const loginOtp = document.getElementById("loginOtp");
      if (!otpLoginCode) {
        const account = [...users, ...builtins].find(user => user.email === email);
        if (!account) {
          authMessage("No demo account found for that email.");
          return false;
        }
        otpLoginEmail = email;
        otpLoginCode = String(Math.floor(100000 + Math.random() * 900000));
        authMessage(`Simulated OTP for ${email}: ${otpLoginCode}. Delivery is not connected to any service.`);
        setAuthModeIntegrated("otp");
        document.getElementById("authEmail").value = email;
        return false;
      }
      if (email !== otpLoginEmail || loginOtp?.value !== otpLoginCode) {
        authMessage("The simulated OTP is incorrect or expired.");
        return false;
      }
      const account = [...users, ...builtins].find(user => user.email === email);
      otpLoginCode = "";
      return completeLogin(account);
    }
    if (mode === "forgot") {
      const user = users.find(entry => entry.email === email);
      if (!user) {
        authMessage("No account found with this email. Please register first.");
        return false;
      }
      if (!resetCode) {
        authMessage("Click Generate Verification Code to continue.");
        return false;
      }
      const newPassword = document.getElementById("resetPassword")?.value || "";
      if (email !== resetEmail ||
          document.getElementById("resetOtp")?.value !== resetCode ||
          newPassword.length < 8 ||
          newPassword !== document.getElementById("resetConfirm")?.value) {
        authMessage("Verification code or new password is invalid.");
        return false;
      }
      user.password = newPassword;
      persistUsers();
      resetCode = "";
      resetEmail = "";
      document.getElementById("resetCodeMessage").textContent = "";
      document.getElementById("resetCodeMessage").classList.remove("show");
      authMessage("Password reset successfully. Please log in.");
      setAuthModeIntegrated("login");
      document.getElementById("authEmail").value = email;
      return false;
    }
    const account = [...users, ...builtins].find(user => user.email === email);
    if (!account) {
      authMessage("No account found with this email. Please register first.");
      return false;
    }
    if (account.password !== password) {
      authMessage("Incorrect password. Please try again or click Forgot Password.");
      return false;
    }
    return completeLogin(account);
  }

  function completeLogin(account) {
    currentUser = { name: account.name, email: account.email, role: account.role, phone: account.phone || "" };
    localStorage.setItem("rtCurrentUser", JSON.stringify(currentUser));
    document.getElementById("roleSelect").value = currentUser.role;
    updateAccountNav();
    applyRoleNavigation();
    authMessage(`Welcome, ${account.name}! You are logged in as ${account.role}.`);
    notify("Logged in successfully. Browser-only demo authentication is not production-secure.");
    const action = pendingAuthAction;
    pendingAuthAction = null;
    setTimeout(() => {
      if (account.role === "Admin" || account.role === "Theatre Manager") {
        showPageIntegrated("manage");
        if (action) notify("That customer-only action was not resumed. Sign in as a Customer to continue.");
        return;
      }
      if (!action) {
        showPageIntegrated("home");
        return;
      }
      if (action.type === "booking") {
        showPageIntegrated("seats");
        window.confirmBooking();
      } else if (action.type === "food") {
        showPageIntegrated("food");
        placeFoodOrderIntegrated();
      } else if (action.type === "payment") {
        openPaymentIntegrated(action.kind, action.amount, action.details);
      }
    }, 200);
    return false;
  }

  function logoutIntegrated() {
    currentUser = null;
    pendingAuthAction = null;
    activePayment = null;
    pendingPayment = null;
    localStorage.removeItem("rtCurrentUser");
    document.getElementById("roleSelect").value = "Customer";
    document.getElementById("paymentModal").style.display = "none";
    updateAccountNav();
    applyRoleNavigationIntegrated();
    showPageIntegrated("home");
    renderManageIntegrated();
    notify("Logged out.");
  }

  function applyRoleNavigationIntegrated() {
    const role = currentUser?.role || "";
    document.getElementById("roleSelect").value = role;
    document.getElementById("roleSelect").style.display = "none";
    document.querySelectorAll(".navlinks button").forEach(button => {
      const page = button.dataset.page;
      const visible = page === "manage" ? ["Admin", "Theatre Manager"].includes(role) :
        page === "bookings" ? role === "Customer" : true;
      button.style.display = visible ? "" : "none";
    });
  }

  function showPageIntegrated(id) {
    if (id === "manage" && !["Admin", "Theatre Manager"].includes(currentUser?.role)) {
      notify("Sign in with the matching Admin or Theatre Manager demo account to access management.");
      id = "home";
    }
    if (id === "bookings" && currentUser?.role !== "Customer") {
      notify("Sign in as a Customer to view personal bookings.");
      id = "home";
    }
    if (id === "account" && currentUser) {
      id = currentUser.role === "Customer" ? "home" : "manage";
    }
    document.querySelectorAll(".section").forEach(section => section.classList.remove("active"));
    document.getElementById(id).classList.add("active");
    document.querySelectorAll(".navlinks button").forEach(button =>
      button.classList.toggle("active", button.dataset.page === id)
    );
    if (id === "bookings") renderHistoryIntegrated();
    if (id === "manage") renderManageIntegrated();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function loadMenu() {
    const storedMenu = readList("rtFoodMenu");
    if (storedMenu.length) {
      foods.splice(0, foods.length, ...storedMenu);
    } else {
      localStorage.setItem("rtFoodMenu", JSON.stringify(foods));
    }
  }

  function restoreValidatedSession() {
    let session = null;
    try {
      session = JSON.parse(localStorage.getItem("rtCurrentUser") || "null");
    } catch (error) {
      console.error("Could not restore the demo session.", error);
    }
    if (!session?.email || !session.role) {
      currentUser = null;
      localStorage.removeItem("rtCurrentUser");
      return;
    }
    const email = String(session.email).toLowerCase();
    const builtin = builtins.find(account =>
      account.email.toLowerCase() === email && account.role === session.role
    );
    const registeredCustomer = session.role === "Customer"
      ? users.find(account =>
          account.email?.toLowerCase() === email && account.role === "Customer"
        )
      : null;
    const account = builtin || registeredCustomer;
    if (!account || (session.name && session.name !== account.name)) {
      currentUser = null;
      localStorage.removeItem("rtCurrentUser");
      return;
    }
    currentUser = {
      name: account.name,
      email: account.email,
      role: account.role,
      phone: account.phone || ""
    };
    localStorage.setItem("rtCurrentUser", JSON.stringify(currentUser));
  }

  function connectExistingEvents() {
    const bookingDateInput = document.getElementById("bookingDate");
    bookingDateInput.min = todayDate();
    bookingDateInput.value = todayDate();
    bookingDateInput.addEventListener("change", () => {
      selectedSeats = [];
      renderSeatsIntegrated();
    });
    document.getElementById("bookingTheatre").addEventListener("change", renderSeatsIntegrated);
    document.getElementById("bookingTime").addEventListener("change", renderSeatsIntegrated);
    document.getElementById("accountNav").onclick = () => {
      if (currentUser) {
        if (confirm(`Log out of ${currentUser.email}?`)) logoutIntegrated();
      } else {
        setAuthModeIntegrated("login");
        showPageIntegrated("account");
      }
    };
    document.getElementById("roleSelect").addEventListener("change", roleChangeGuard, true);
    document.getElementById("authForm").onsubmit = handleAuthIntegrated;
    document.getElementById("generateResetCode").onclick = generateResetCode;
    document.getElementById("paymentMethod").addEventListener("change", renderPaymentFields);
    const modeButtons = document.querySelector("#account .filters");
    if (modeButtons && !document.getElementById("otpLoginButton")) {
      const otpButton = document.createElement("button");
      otpButton.id = "otpLoginButton";
      otpButton.className = "secondary";
      otpButton.textContent = "Login with simulated OTP";
      otpButton.onclick = () => {
        otpLoginCode = "";
        setAuthModeIntegrated("otp");
      };
      modeButtons.appendChild(otpButton);
    }

    function generateResetCode() {
      const email = document.getElementById("authEmail").value.trim().toLowerCase();
      const account = users.find(user => user.email === email);
      if (!account) {
        resetCode = "";
        resetEmail = "";
        document.getElementById("resetCodeMessage").textContent = "";
        document.getElementById("resetCodeMessage").classList.remove("show");
        document.getElementById("authSubmit").hidden = true;
        document.getElementById("authOtpFields").innerHTML =
          '<p class="muted small">Generate a simulated verification code to continue.</p>';
        authMessage("No account found with this email. Please register first.");
        return;
      }
      resetEmail = email;
      resetCode = String(Math.floor(100000 + Math.random() * 900000));
      setAuthModeIntegrated("forgot");
      const message = document.getElementById("resetCodeMessage");
      message.textContent = `Demo verification code: ${resetCode}`;
      message.classList.add("show");
      document.getElementById("authEmail").value = email;
    }
  }

  window.renderMovies = renderMoviesIntegrated;
  window.renderSeats = renderSeatsIntegrated;
  window.toggleSeat = toggleSeatIntegrated;
  window.openPayment = openPaymentIntegrated;
  window.closePayment = closePaymentIntegrated;
  window.processPayment = processPaymentIntegrated;
  window.__REELTIME_TEST__ = Object.freeze({
    // In DevTools, call setNextPaymentOutcome("success" | "failure" | "pending") before Pay Now.
    setNextPaymentOutcome(outcome) {
      if (!["success", "pending", "failure"].includes(outcome)) {
        throw new Error("Payment outcome must be success, pending, or failure.");
      }
      nextPaymentTestOutcome = outcome;
    },
    clearNextPaymentOutcome() {
      nextPaymentTestOutcome = null;
    }
  });
  window.confirmBooking = function () {
    if (!currentUser || currentUser.role !== "Customer") {
      if (currentUser) {
        notify("Log out and sign in with a Customer account before booking seats.");
      } else {
        pendingAuthAction = { type: "booking" };
        notify("Log in as a Customer to continue booking. Your selected show and seats will be kept.");
        setAuthModeIntegrated("login");
        showPageIntegrated("account");
      }
      return;
    }
    if (!selectedSeats.length) {
      notify("Please select at least one available seat.");
      return;
    }
    const selectedDate = document.getElementById("bookingDate").value;
    if (!selectedDate || selectedDate < todayDate()) {
      notify("Choose a valid show date today or later.");
      return;
    }
    const showKey = selectedShowKey();
    const latestBookings = readList("rtBookings");
    const selectedByOther = selectedSeats.some(seat => latestBookings.some(booking =>
      !["Cancelled", "Cancelled — refund pending"].includes(booking.status) &&
      bookingShowKey(booking) === showKey &&
      (booking.seats || []).includes(seat)
    ));
    if (selectedByOther) {
      bookings = latestBookings;
      renderSeatsIntegrated();
      notify("One or more selected seats were just booked. Please choose again.");
      return;
    }
    const bookingDetails = {
      movieId: selectedMovie.id,
      seats: [...selectedSeats],
      theatre: document.getElementById("bookingTheatre").value,
      showDate: selectedDate,
      time: document.getElementById("bookingTime").value
    };
    openPaymentIntegrated(
      "booking",
      selectedSeats.length * ticketPrice(
        selectedMovie,
        document.getElementById("bookingTheatre").value,
        selectedDate,
        document.getElementById("bookingTime").value
      ),
      { bookingDetails }
    );
  };
  window.renderFood = renderFoodIntegrated;
  window.renderCart = renderCartIntegrated;
  window.addFood = addFoodIntegrated;
  window.placeFoodOrder = placeFoodOrderIntegrated;
  window.renderHistory = renderHistoryIntegrated;
  window.ticket = ticketIntegrated;
  window.viewFoodReceipt = viewFoodReceipt;
  window.checkPaymentStatus = checkPaymentStatusIntegrated;
  window.cancelBooking = cancelBookingIntegrated;
  window.decideCancellation = decideCancellationIntegrated;
  window.cancelFoodOrder = cancelFoodOrder;
  window.editFoodOrder = editFoodOrder;
  window.saveFoodOrderUpdate = saveFoodOrderUpdate;
  window.addFoodOrderEditItem = addFoodOrderEditItem;
  window.syncFoodOrderEditRow = syncFoodOrderEditRow;
  window.resumeFoodAdjustment = resumeFoodAdjustment;
  window.submitFoodFeedback = submitFoodFeedback;
  window.retryPayment = retryPaymentIntegrated;
  window.updateOrder = updateOrderIntegrated;
  window.requestBookingRefund = requestBookingRefund;
  window.decideRefund = decideRefund;
  window.processRefund = processRefund;
  window.generatePaymentReport = generatePaymentReport;
  window.setSchedule = setSchedule;
  window.updateFoodMenu = updateFoodMenu;
  window.addComboOffer = addComboOffer;
  window.updateSeatBlock = updateSeatBlock;
  window.renderManage = renderManageIntegrated;
  window.setAuthMode = setAuthModeIntegrated;
  window.handleAuth = handleAuthIntegrated;
  window.fillDemo = function (email, password) {
    document.getElementById("authEmail").value = email;
    document.getElementById("authPassword").value = password;
    setAuthModeIntegrated("login");
    authMessage("Demo credentials filled. Click Login to continue.");
  };
  window.logoutDemo = logoutIntegrated;
  window.applyRoleNavigation = applyRoleNavigationIntegrated;
  window.showPage = showPageIntegrated;
  window.addMovieAdmin = function () {
    if (currentUser?.role !== "Admin") {
      notify("Sign in with the Admin demo account to add movies.");
      return;
    }
    const title = document.getElementById("newMovieTitle")?.value.trim();
    const genre = document.getElementById("newMovieGenre")?.value.trim();
    const rating = document.getElementById("newMovieRating")?.value.trim() || "U/A";
    const duration = document.getElementById("newMovieDuration")?.value.trim() || "2h";
    const location = document.getElementById("newMovieLocation")?.value.trim() || "ReelTime Vellore";
    const price = Number(document.getElementById("newMoviePrice")?.value);
    if (!title || !genre || !Number.isFinite(price) || price <= 0) {
      notify("Enter movie title, genre and a valid ticket price.");
      return;
    }
    movies.push({
      id: Date.now(),
      title,
      genre,
      rating,
      duration,
      price,
      location,
      tag: "ADMIN ADDED",
      img: "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=700&q=80"
    });
    localStorage.setItem("rtMovies", JSON.stringify(movies));
    renderMoviesIntegrated();
    document.getElementById("homeMovies").innerHTML = movies.slice(0, 4).map(movieCard).join("");
    renderManageIntegrated();
    notify("Movie added successfully.");
  };
  window.deleteMovieAdmin = function (id) {
    if (currentUser?.role !== "Admin") {
      notify("Sign in with the Admin demo account to delete movies.");
      return;
    }
    const movie = movies.find(item => item.id === id);
    if (!movie || !confirm(`Delete ${movie.title} from the movie list?`)) return;
    movies.splice(movies.indexOf(movie), 1);
    localStorage.setItem("rtMovies", JSON.stringify(movies));
    renderMoviesIntegrated();
    document.getElementById("homeMovies").innerHTML = movies.slice(0, 4).map(movieCard).join("");
    renderManageIntegrated();
    notify("Movie deleted.");
  };

  loadMenu();
  restoreValidatedSession();
  paymentRecords = readList("rtPayments");
  refundRecords = readList("rtRefunds");
  schedules = readObject("rtSchedules");
  blockedSeats = readObject("rtBlockedSeats");
  feedbackRecords = readList("rtFoodFeedback");
  updateShowSelectors();
  connectExistingEvents();
  setAuthModeIntegrated("login");
  updateAccountNav();
  applyRoleNavigationIntegrated();
  renderManageIntegrated();
  renderMoviesIntegrated();
  document.getElementById("homeMovies").innerHTML = movies.slice(0, 3).map(movieCard).join("");
  renderFoodIntegrated();
  renderHistoryIntegrated();
  showPageIntegrated(currentUser?.role === "Admin" || currentUser?.role === "Theatre Manager"
    ? "manage"
    : "home");
  updateFoodModificationTimers();
  setInterval(updateFoodModificationTimers, 1000);
})();
