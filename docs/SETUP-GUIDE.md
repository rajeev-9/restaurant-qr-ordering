# Restaurant ordering setup guide

## 1. Put it online for real use

The GitHub Pages demo keeps data in one browser. Real use needs the server, because owner, staff and customers use different phones.

You need a host that runs Node.js 22.13+ and **keeps files on a disk**: a small VPS, or Render with a paid disk. A free host without a disk loses all data at every restart. Check the host's current price before you quote.

**Render:** New > Blueprint > choose this repository. `render.yaml` fills in the rest. Type the secret values when asked.

**VPS:** copy the project, copy `.env.example` to `.env`, fill it in, run `npm start` under systemd or pm2, and put Caddy or nginx with HTTPS in front. Set `TRUST_PROXY=1`.

Then:
1. Point the client's domain at the host.
2. Set `PUBLIC_URL` to the final address, starting with https://. Links and QR codes use the address, so decide it before printing anything.
3. Run **one** copy of the server only.
4. **Backup:** copy the data folder every day while the server is stopped, or use `sqlite3 data/app.db ".backup copy.db"`. Test one restore before the client starts.

Each restaurant gets its own copy of the server.

## 2. Set up the restaurant
1. Open `/manager.html` and log in with `OWNER_LOGIN` and `OWNER_PASSWORD`.
2. **Settings:** name, address, timing, UPI ID, GST number, delivery charge, offer.
3. **Menu:** three sample dishes are there. Edit or remove them and add the real menu. Toppings go one per line: `Extra cheese 40`. Press **Upload photo** in a dish to add its picture from the gallery or camera; it is made smaller by itself. Photos are saved in the data folder, so include that whole folder in the backup.
4. **QR codes:** set the number of tables, print, and put each card on its table. Scan every card once.
5. **Settings > Staff logins:** make one login each for kitchen, waiters and managers.
6. Kitchen: open `/kitchen.html` on a tablet, press **Turn on sound**, and keep the screen on.

## 3. Train the staff (one hour)
Run three pretend orders: a table with toppings, a takeaway, and one cancelled order. Never accept a UPI screenshot; match the UTR in the bank app. When a table leaves, press **Free the table** so the next guest starts fresh.

## 4. n8n, Google Sheets and WhatsApp offers
1. In Google Sheets make a sheet named `Orders` with the headings: Order, Date, Type, Table, Items, Total, Offers.
2. In n8n import `n8n/new-order-workflow.json`. Paste the sheet link and connect the Google account.
3. In the **New order** step create a Header Auth credential: name `x-plateqr-secret`, value a long random text. Put the same text in `N8N_SECRET` and the step's production address in `N8N_WEBHOOK_URL`.
4. For WhatsApp: in Meta create a marketing template `next_visit_offer` with one variable, and wait for approval. Paste the phone number ID. Create another Header Auth credential for that step: name `Authorization`, value `Bearer YOUR_TOKEN`.
5. Import `n8n/stop-workflow.json`, paste your website address and use the `x-plateqr-secret` credential. This makes STOP work. **Do not send offers until STOP works.**
6. Turn both workflows on and place a test order.

Without n8n, offers can still be sent by hand from the Customers screen.

## 5. Razorpay (optional)
The **restaurant** opens the account. Put the key ID, key secret and a webhook secret in the server settings. In Razorpay add the webhook `https://YOUR-SITE/api/hooks/razorpay` with the event `payment_link.paid`. Try it in test mode first.

## Good to know
- If n8n is down, orders still work. Failed rows retry, then show a **Try again** button.
- Money that arrives after an order was cancelled shows as **Refund needed**.
- Orders older than one year are removed; download Excel files for the accountant.
- Menu prices include GST. Ask the restaurant's accountant which GST rate to enter.
