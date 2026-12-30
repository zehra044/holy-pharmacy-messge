# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **src/app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Customer portal

Employees continue to sign in with their work email. An Owner or Manager can open a customer profile and choose **Set up customer portal** to create a separate customer login. Share the registered phone number and initial password with the customer through a private channel. Customers sign in with the business name, their registered phone number, and that password. If business names are not unique, customer sign-in rejects the ambiguous name.

Customers choose **Customer** on the sign-in screen. The portal is for recording Holy Pharmacy invoices, not requesting new products. Customers enter the invoice number, collection date, quantities, and prices for up to 300 items; the collection date defaults to today and can be changed with the native date picker. Confirming an invoice immediately posts a customer-attributed credit to that customer's balance, and an invoice number can only be recorded once per business.

Customers can also record cash they have already paid to Holy Pharmacy. Confirming a cash payment immediately reduces their balance and is attributed to their customer account for audit and correction.

On the staff side, Payment reminders lets staff search and select the customers who should receive a reminder. Each selected customer gets a personalized SMS composer one at a time; unselected customers are skipped. The app uses green (`#147653`) for primary actions and positive financial states, and royal blue (`#4169E1`) for navigation, selected options, and secondary actions. Keep the two roles distinct; use neutral surfaces and text for layout and content.

The portal, invoice, and customer-payment endpoints require the additive Prisma migrations in `backend/prisma/migrations`. Before starting the backend with the updated code, apply migrations and regenerate Prisma Client from the `backend` directory:

```bash
npx prisma migrate deploy
npx prisma generate
```

Continue setting `EXPO_PUBLIC_API_URL` to the reachable backend URL for the device or emulator.

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **example** directory and create a blank **src/app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
