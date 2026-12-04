
/*
 * SMART MOVIE TICKET BOOKING SYSTEM
 * OOAD Class Implementation
 *
 * Based on the submitted UML class diagrams:
 * Booking Module: PDF page 16
 * Food Ordering Module: PDF page 17
 * Payment Module: PDF page 19
 *
 * Browser-compatible implementation.
 */

// =====================================================
// 1. BOOKING MODULE
// =====================================================

class Customer {
  constructor(customerId, name, phone, email = "") {
    this.customerId = customerId;
    this.name = name;
    this.phone = phone;
    this.email = email;
  }

  bookTicket() {
    return true;
  }

  placeOrder() {
    return true;
  }
}

class TheatreManager {
  constructor(managerId) {
    this.managerId = managerId;
  }

  manageShows(shows = []) {
    return shows;
  }

  updateSchedule(show, showTime) {
    if (show) show.showTime = showTime;
    return show;
  }
}

class Theatre {
  constructor(theatreId, name, location) {
    this.theatreId = theatreId;
    this.name = name;
    this.location = location;
  }

  displayShows(shows = []) {
    return shows;
  }
}

class Movie {
  constructor(movieId, title, genre, duration, extra = {}) {
    this.movieId = movieId;
    this.title = title;
    this.genre = genre;
    this.duration = duration;

    // Additional display information used by the website.
    Object.assign(this, extra);
  }

  viewMovie() {
    return {
      movieId: this.movieId,
      title: this.title,
      genre: this.genre,
      duration: this.duration
    };
  }
}

class Show {
  constructor(showId, showTime, ticketPrice, movie = null, theatre = null) {
    this.showId = showId;
    this.showTime = showTime;
    this.ticketPrice = Number(ticketPrice) || 0;
    this.movie = movie;
    this.theatre = theatre;
    this.seats = [];
  }

  checkAvailability(seats = this.seats) {
    return seats.filter(
      seat => seat.status === "Available"
    );
  }
}

class Seat {
  constructor(seatNo, seatType = "Standard", status = "Available") {
    this.seatNo = seatNo;
    this.seatType = seatType;
    this.status = status;
  }

  reserveSeat() {
    if (this.status !== "Available") return false;

    this.status = "Reserved";
    return true;
  }

  releaseSeat() {
    this.status = "Available";
    return true;
  }
}

class Booking {
  constructor(
    bookingId,
    bookingDate,
    totalAmount,
    bookingStatus = "Pending",
    details = {}
  ) {
    this.bookingId = bookingId;
    this.bookingDate = bookingDate;
    this.totalAmount = Number(totalAmount) || 0;
    this.bookingStatus = bookingStatus;

    // UML relationships.
    this.customer = details.customer || null;
    this.show = details.show || null;
    this.seats = details.seats || [];
    this.ticket = details.ticket || null;
    this.bookingSummary = details.bookingSummary || null;

    // Existing website compatibility fields.
    this.id = details.id || bookingId;
    this.movie = details.movie || this.show?.movie?.title || "";
    this.theatre = details.theatre || this.show?.theatre?.name || "";
    this.time = details.time || this.show?.showTime || "";
    this.showDate = details.showDate || "";
    this.total = this.totalAmount;
    this.status = bookingStatus;
    this.date = details.date || bookingDate;
    this.payment = details.payment || "";
    this.paymentMethod = details.paymentMethod || "";
    this.owner = details.owner || "";
  }

  confirmBooking() {
    this.bookingStatus = "Confirmed";
    this.status = "Confirmed";
    return this;
  }

  cancelBooking() {
    this.bookingStatus = "Cancelled";
    this.status = "Cancelled";
    return this;
  }

  getBookingDetails() {
    return {
      bookingId: this.bookingId,
      bookingDate: this.bookingDate,
      totalAmount: this.totalAmount,
      bookingStatus: this.bookingStatus,
      movie: this.movie,
      theatre: this.theatre,
      showDate: this.showDate,
      time: this.time,
      seats: this.seats
    };
  }
}

class Ticket {
  constructor(ticketId, seatNumber, booking = null, price = 0) {
    this.ticketId = ticketId;
    this.seatNumber = seatNumber;
    this.booking = booking;
    this.price = Number(price) || 0;
  }

  downloadTicket() {
    return {
      ticketId: this.ticketId,
      seatNumber: this.seatNumber,
      price: this.price
    };
  }
}

class GenerateSummary {
  constructor(summaryId) {
    this.summaryId = summaryId;
  }

  generateETicket(booking) {
    return {
      summaryId: this.summaryId,
      bookingId: booking?.bookingId,
      totalAmount: booking?.totalAmount,
      paymentStatus: booking?.payment || booking?.status
    };
  }
}

class CounterBooking {
  constructor(email) {
    this.email = email;
  }

  generateETicket(booking) {
    return new GenerateSummary(
      booking?.bookingId || Date.now()
    ).generateETicket(booking);
  }
}

class BookingService {
  constructor(movieList = []) {
    this.movieList = movieList;
  }

  searchMovie(query = "") {
    const q = String(query).toLowerCase();

    return this.movieList.filter(movie =>
      `${movie.title} ${movie.genre}`
        .toLowerCase()
        .includes(q)
    );
  }

  checkSeats(show) {
    return show ? show.checkAvailability() : [];
  }

  confirmBooking(booking) {
    return booking.confirmBooking();
  }
}

class BookingManager {
  constructor(bookingService) {
    this.bookingService = bookingService;
  }

  searchMovie(query) {
    return this.bookingService.searchMovie(query);
  }

  checkSeats(show) {
    return this.bookingService.checkSeats(show);
  }

  confirmBooking(booking) {
    return this.bookingService.confirmBooking(booking);
  }
}


// =====================================================
// 2. FOOD ORDERING MODULE
// =====================================================

class FoodOrderCustomer {
  constructor(customerId, name, phone) {
    this.customerId = customerId;
    this.name = name;
    this.phone = phone;
  }

  login() {
    return true;
  }

  bookTicket() {
    return true;
  }
}

class FoodOrderer {
  constructor(orderId, status = "Pending", totalAmount = 0) {
    this.orderId = orderId;
    this.status = status;
    this.totalAmount = Number(totalAmount) || 0;
    this.items = [];

    // Website compatibility fields.
    this.id = orderId;
    this.orderDate = new Date().toLocaleString();
  }

  get total() {
    return this.totalAmount;
  }

  set total(value) {
    const amount = Number(value);
    this.totalAmount = Number.isFinite(amount) ? amount : 0;
  }

  addItem(foodItem, quantity = 1) {
    this.items.push(new OrderedFood(
      `${this.orderId}-${this.items.length + 1}`,
      quantity,
      foodItem
    ));
    this.calculateTotal();
    return this;
  }

  calculateTotal() {
    this.totalAmount = this.items.reduce((sum, item) => {
      const food = item.foodItem || item;
      const price = Number(food.price ?? food.comboPrice ?? item.price);
      const quantity = Number(item.quantity ?? item.qty) || 1;

      return sum + (Number.isFinite(price) ? price : 0) * quantity;
    }, 0);

    return this.totalAmount;
  }

  updateOrder(status) {
    const validTransitions = {
      Pending: ["Confirmed"],
      Confirmed: ["Preparing"],
      Preparing: ["Ready", "Ready for Pickup"],
      Ready: ["Delivered"],
      "Ready for Pickup": ["Delivered"],
      Delivered: ["Completed"]
    };
    if (status === this.status) return this;
    if (!validTransitions[this.status]?.includes(status)) return false;
    this.status = status;
    return this;
  }

  cancelOrder() {
    if (
      ["Preparing", "Ready", "Ready for Pickup", "Delivered", "Completed", "Cancelled"].includes(this.status)
    ) {
      return false;
    }

    this.status = "Cancelled";
    return true;
  }
}

class OrderedFood {
  constructor(
    orderedFoodId,
    quantity = 1,
    foodItem = null,
    customization = null
  ) {
    this.orderedFoodId = orderedFoodId;
    this.quantity = Number(quantity) || 1;
    this.foodItem = foodItem;
    this.customization = customization;
  }
}

class FoodItem {
  constructor(foodId, foodName, price, category = "") {
    this.foodId = foodId;
    this.foodName = foodName;
    this.price = Number(price) || 0;
    this.category = category;
  }
}

class Snack extends FoodItem {}
class Beverage extends FoodItem {}
class Dessert extends FoodItem {}

class CustomizeFood {
  constructor(
    size = "Regular",
    extraCheese = false,
    extraSauce = false
  ) {
    this.size = size;
    this.extraCheese = Boolean(extraCheese);
    this.extraSauce = Boolean(extraSauce);
  }
}

class ComboMeal {
  constructor(comboId, comboPrice, items = []) {
    this.comboId = comboId;
    this.comboPrice = Number(comboPrice) || 0;
    this.items = items;
  }
}

class Menu {
  constructor(menuId, items = []) {
    this.menuId = menuId;
    this.items = items;
  }

  displayMenu() {
    return this.items;
  }

  addItem(item) {
    this.items.push(item);
    return item;
  }
}

class FoodTheatreManager {
  constructor(managerId) {
    this.managerId = managerId;
  }

  updateOrder(order, status) {
    return order.updateOrder(status);
  }

  manageMenu(menu, items) {
    menu.items = items;
    return menu;
  }
}


// =====================================================
// 3. PAYMENT MODULE
// =====================================================

class Refund {
  constructor(refundID, amount, status = "Requested") {
    this.refundID = refundID;
    this.amount = Number(amount) || 0;
    this.status = status;
  }

  requestRefund() {
    this.status = "Requested";
    return this;
  }

  rejectRefund() {
    this.status = "Rejected";
    return this;
  }

  approveRefund() {
    this.status = "Approved";
    return this;
  }
}

class Payment {
  constructor(paymentID, amount, status = "Pending", details = {}) {
    this.paymentID = paymentID;
    this.amount = Number(amount) || 0;
    this.status = status;

    this.paymentMethod = details.paymentMethod || null;
    this.paymentGateway = details.paymentGateway || null;
    this.receipt = details.receipt || null;
    this.booking = details.booking || null;
    this.refund = details.refund || null;
  }

  makePayment(method = this.paymentMethod) {
    this.paymentMethod = method;
    this.status = "Processing";
    return this;
  }

  retryPayment() {
    this.status = "Retrying";
    return this;
  }
}

class PaymentMethod {
  constructor(id) {
    this.id = id;
  }

  pay(payment) {
    payment.makePayment(this.constructor.name);
    return payment;
  }

  validateDetails(details) {
    return Boolean(String(details ?? "").trim());
  }
}

class CreditCard extends PaymentMethod {}
class DebitCard extends PaymentMethod {}
class UPI extends PaymentMethod {}
class NetBanking extends PaymentMethod {}
class DigitalWallet extends PaymentMethod {}

class PaymentGateway {
  constructor(gatewayID) {
    this.gatewayID = gatewayID;
  }

  verifyTransaction(payment) {
    return (
      payment instanceof Payment &&
      payment.amount > 0
    );
  }

  processPayment(payment, outcome = "success") {
    if (!this.verifyTransaction(payment)) {
      payment.status = "Failed";
      return payment;
    }

    payment.status =
      outcome === "success"
        ? "Success"
        : outcome === "pending"
        ? "Pending"
        : "Failed";

    return payment;
  }
}

class Receipt {
  constructor(receiptNo, date, amount) {
    this.receiptNo = receiptNo;
    this.date = date;
    this.amount = Number(amount) || 0;
  }

  viewReceipt() {
    return {
      receiptNo: this.receiptNo,
      date: this.date,
      amount: this.amount
    };
  }

  downloadReceipt() {
    return this.viewReceipt();
  }
}

class PaymentReport {
  constructor(reportID) {
    this.reportID = reportID;
  }

  generateReport(payments = []) {
    return {
      reportID: this.reportID,
      count: payments.length,
      totalAmount: payments
        .filter(payment => payment.status === "Success")
        .reduce((sum, payment) => sum + payment.amount, 0),
      payments
    };
  }
}

class Admin {
  constructor(adminID) {
    this.adminID = adminID;
  }

  managePaymentRecords(payments = []) {
    return payments;
  }

  monitorFailedTransactions(payments = []) {
    return payments.filter(
      payment => payment.status === "Failed"
    );
  }

  generatePaymentReport(payments = []) {
    return new PaymentReport(Date.now()).generateReport(payments);
  }
}


// =====================================================
// 4. EXPORT CLASSES FOR THE EXISTING WEBSITE
// =====================================================

window.OOAD = {
  // Booking module
  Customer,
  TheatreManager,
  Theatre,
  Movie,
  Show,
  Seat,
  Booking,
  Ticket,
  GenerateSummary,
  CounterBooking,
  BookingService,
  BookingManager,

  // Food ordering module
  FoodOrderCustomer,
  FoodOrderer,
  OrderedFood,
  FoodItem,
  Snack,
  Beverage,
  Dessert,
  CustomizeFood,
  ComboMeal,
  Menu,
  FoodTheatreManager,

  // Payment module
  Refund,
  Payment,
  PaymentMethod,
  CreditCard,
  DebitCard,
  UPI,
  NetBanking,
  DigitalWallet,
  PaymentGateway,
  Receipt,
  PaymentReport,
  Admin,

  // UML labels for reference
  umlNames: {
    "Customer": Customer,
    "Theatre Manager": TheatreManager,
    "Theatre": Theatre,
    "Booking": Booking,
    "Booking Service": BookingService,
    "Booking Manager": BookingManager,
    "Ticket": Ticket,
    "GenerateSummary": GenerateSummary,
    "Seat": Seat,
    "Counter Booking": CounterBooking,
    "Show": Show,
    "Movie": Movie,

    "customer": FoodOrderCustomer,
    "foodorderer": FoodOrderer,
    "customize food": CustomizeFood,
    "orderedfood": OrderedFood,
    "food item": FoodItem,
    "snack": Snack,
    "beverage": Beverage,
    "dessert": Dessert,
    "menu": Menu,
    "combomeal": ComboMeal,
    "theatermanager": FoodTheatreManager,

    "payment": Payment,
    "payment gateway": PaymentGateway,
    "UPI": UPI,
    "creditcard": CreditCard,
    "debit card": DebitCard,
    "credit card": CreditCard,
    "digitalwallet": DigitalWallet,
    "netbanking": NetBanking,
    "net banking": NetBanking,
    "receipt": Receipt,
    "Refund": Refund,
    "Admin": Admin,
    "Payment method": PaymentMethod,
    "Payment report": PaymentReport
  }
};
