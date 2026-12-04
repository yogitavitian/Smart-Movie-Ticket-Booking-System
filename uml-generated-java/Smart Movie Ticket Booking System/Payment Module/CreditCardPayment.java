public class CreditCardPayment extends Payment {
    private String cardNumber;
    private String cardHolderName;
    private String expiryDate;
    private String cvv;

    public boolean validateCard() {
        // TODO: implement according to project requirements
        return false;
    }

    @Override
    public boolean processPayment() {
        // TODO: implement according to project requirements
        return false;
    }
}
