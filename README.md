# PlateQR: restaurant QR ordering

Customers scan the code on their table, order from their phone and follow the order. The kitchen and the manager see it at once.

**Live demo:** https://rajeev-9.github.io/restaurant-qr-ordering/demo.html (three screens on one page; invented data, saved only in your browser)

| Try as | Login | Password |
|---|---|---|
| Manager | manager | manager-demo |
| Kitchen | kitchen | kitchen-demo |
| Waiter | waiter | waiter-demo |

These logins exist only in demo mode.

## Features
- **Table ordering:** a secret QR code per table, toppings, veg filter, notes, live total
- **Order number and tracking:** accepted, preparing, ready, served
- **Kitchen screen:** new-order sound, late-order warning, sold-out switch
- **Manager:** tables, bills, payments, waiter calls, menu with photo upload, QR card printing, reports, Excel export
- **Takeaway and delivery** from the restaurant's own website
- **n8n automation:** every order in Google Sheets; WhatsApp offer only with the customer's permission
- **Payments:** cash, card, UPI with UTR check, optional Razorpay

## Run it
Needs Node.js 22.13 or newer. There is nothing to install.

    npm run demo     # demo at http://localhost:3000/demo.html
    npm test         # tests
    npm start        # real use, after copying .env.example to .env

`public/js/core.js` holds the rules and decides every price; the server never trusts a price from a phone. See [the setup guide](docs/SETUP-GUIDE.md).

QR codes use [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT).
