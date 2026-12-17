import { google } from "googleapis";

const auth = new google.auth.GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});
const sheets = google.sheets({ version: "v4", auth });

const res = await sheets.spreadsheets.get({
    spreadsheetId: process.env.SHEET_ID!,
});
console.log(res.data.sheets?.map((s) => s.properties?.title));