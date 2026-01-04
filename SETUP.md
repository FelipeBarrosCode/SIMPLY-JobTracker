# Quick Setup Guide

## Step 1: Get Google OAuth Client ID

1. Go to https://console.cloud.google.com/
2. Create a new project (or select existing)
3. Enable APIs:
   - Go to "APIs & Services" → "Library"
   - Search and enable "Google Drive API"
   - Search and enable "Google Sheets API"
4. Create OAuth Credentials:
   - Go to "APIs & Services" → "Credentials"
   - Click "Create Credentials" → "OAuth 2.0 Client ID"
   - Application type: **Chrome Extension**
   - Name: "Job Application Tracker"
   - Click "Create"
5. Copy the Client ID (looks like: `123456789-abcdefg.apps.googleusercontent.com`)

## Step 2: Configure Extension

1. Create a `.env` file in the project root
2. Add your Client ID: `CLIENT_ID=your-client-id.apps.googleusercontent.com`
3. Run: `node update-from-env.js` (this will create manifest.json from manifest.template.json with your CLIENT_ID)

**Note:** Make sure your `.env` file has the format:
```
CLIENT_ID=xxxxxx-xxxxx.apps.googleusercontent.com
```

**Security Note:** The `manifest.json` file is now generated from `manifest.template.json` and ignored by git to prevent committing your CLIENT_ID to version control.

## Step 3: Add Extension ID to Google Cloud

1. Load the extension in Chrome (see Step 4)
2. Go to `chrome://extensions/`
3. Find your extension and copy the "Extension ID" (32-character string)
4. Go back to Google Cloud Console → Your OAuth Client
5. Add the Extension ID to "Authorized JavaScript origins" (if required)

## Step 4: Load Extension in Chrome

1. Open Chrome
2. Go to `chrome://extensions/`
3. Enable "Developer mode" (top right toggle)
4. Click "Load unpacked"
5. Select the `QuickAPPLYScript` folder
6. Extension should appear in your toolbar

## Step 5: Authentication & Setup

1. Navigate to a job posting page
2. Click the extension icon in your Chrome toolbar
3. Click **"Authenticate & Setup"** (every time you want to use the extension)
4. Grant permissions for Google Drive and Google Sheets
5. The extension will automatically:
   - Search for existing JobTracker sheets in your Google Drive
   - Use the first found JobTracker sheet, or create a new one named "JobTracker-{randomID}"
   - Create a "Job Tracker" folder in your Google Drive (if it doesn't exist)

## Step 6: Track Your First Application

1. Navigate to a job posting page
2. Click the extension icon
3. Click **"Extract from Page"** to auto-fill:
   - Company Name
   - Job Title
   - Job Description
4. Upload your resume and/or cover letter files (optional)
5. Click **"Save to Google Sheet"**

Your files will be saved to `Job Tracker/[Company Name]/` and all information will be logged to the JobTracker sheet!

## New Features

- **Dynamic Sheet Discovery**: Always finds your latest JobTracker sheet automatically
- **Status Tracking**: 8th column with dropdown for tracking application progress
- **Professional Formatting**: Text wrapping for descriptions, proper column widths
- **Trash Recovery**: Automatically handles deleted sheets and creates new ones
- **Session-Based**: No persistent storage - fresh discovery every time

## Troubleshooting

### "Authentication failed"
- Check that Client ID is correct in `manifest.json`
- Ensure APIs are enabled in Google Cloud Console
- Try removing and re-adding the extension

### "This client is restricted to users within its organization"
**Fix this in Google Cloud Console:**
1. Go to Google Cloud Console → Your Project
2. Navigate to **"APIs & Services" → "OAuth consent screen"**
3. Under **"User Type"**, select **"External"** (instead of "Internal")
4. Click **"Save and Continue"**
5. Fill in the required app information (App name, User support email, Developer contact)
6. Click through the scopes (Drive and Sheets should already be there)
7. Add test users if needed, or publish the app
8. Go back to your OAuth Client and it should now work for external users

### "Failed to upload file"
- Check Google Drive API is enabled
- Ensure you granted Drive permissions during authentication

### "Failed to save to sheet"
- The extension automatically finds JobTracker sheets - try re-authenticating
- If your sheet was accidentally deleted or trashed, the extension will create a new one
- Ensure Google Sheets API is enabled
- Make sure the JobTracker sheet is accessible (not restricted)

### Extension not appearing
- Check that all files are in the correct folder
- Verify `manifest.json` is valid JSON
- Check Chrome's extension error page for details

