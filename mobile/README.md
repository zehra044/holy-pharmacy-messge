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

Employees sign in with their work email. Customers choose **Customer** and register with a username, customer name, phone number, password, and currency. Customer sign-in uses only the username and password. Phone ownership is not verified by the app. The customer side is independent from staff-managed customer records. Customers can record purchases with item details; saved item names and last prices are available for their next purchase, and recorded purchase totals update their customer balance.

Customers can record purchases they receive, with a purchase date, quantities, and prices for up to 300 items. Dates display as `DD/MM/YYYY` and default to today. A reference number is optional. Posted purchases add to the customer's balance and inventory; saved item names and last prices can be selected on future purchases. Customers can record cash payments against a selected purchase, and posted payments reduce only their customer balance. Inventory quantities increase with purchases; stock reduction is not tracked yet.

The independent customer migration copies existing customer portal accounts, customer-attributed taken-invoice records and their items, other customer-attributed credits as historical balance entries, and customer-attributed payments. Copied invoice/payment activity is excluded from staff-side balances and history. Old customer portal accounts are deactivated. Pending product requests are not copied. Existing customer usernames are initialized from the saved phone number; new customers choose a username during registration.

On the staff side, Payment reminders lets staff search and select the customers who should receive a reminder. Each selected customer gets a personalized SMS composer one at a time; unselected customers are skipped. The app uses green (`#147653`) for primary actions and positive financial states, and royal blue (`#4169E1`) for navigation, selected options, and secondary actions. Keep the two roles distinct; use neutral surfaces and text for layout and content.

Back up the database before deployment. The portal, invoice, and customer-payment endpoints require the Prisma migrations in `backend/prisma/migrations`. Apply migrations and regenerate Prisma Client from the `backend` directory before starting the updated backend:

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
