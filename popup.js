// Get DOM elements
const companyNameInput = document.getElementById('companyName');
const jobTitleInput = document.getElementById('jobTitle');
const jobDescriptionInput = document.getElementById('jobDescription');
const resumeUpload = document.getElementById('resumeUpload');
const coverLetterUpload = document.getElementById('coverLetterUpload');
const resumeStatus = document.getElementById('resumeStatus');
const coverLetterStatus = document.getElementById('coverLetterStatus');
const sheetIdInput = document.getElementById('sheetId');
const saveBtn = document.getElementById('saveBtn');
const authBtn = document.getElementById('authBtn');
const extractBtn = document.getElementById('extractBtn');
const statusDiv = document.getElementById('status');

let resumeFile = null;
let coverLetterFile = null;
let resumeDriveLink = null;
let coverLetterDriveLink = null;

// Sheet ID is now session-only - always search for existing sheets on authentication

// Extract job description from current page
extractBtn.addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    chrome.tabs.sendMessage(tab.id, { action: 'extractJobInfo' }, (response) => {
      if (response && response.success) {
        if (response.companyName) {
          companyNameInput.value = response.companyName;
        }
        if (response.jobTitle) {
          jobTitleInput.value = response.jobTitle;
        }
        if (response.jobDescription) {
          jobDescriptionInput.value = response.jobDescription;
        }
        showStatus('Job information extracted successfully!', 'success');
      } else {
        showStatus('Could not extract job information. Please enter manually.', 'error');
      }
    });
  } catch (error) {
    showStatus('Error extracting job information: ' + error.message, 'error');
  }
});

// Handle resume upload
resumeUpload.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) {
    resumeFile = file;
    resumeStatus.textContent = `Selected: ${file.name} (${(file.size / 1024).toFixed(2)} KB)`;
  }
});

// Handle cover letter upload
coverLetterUpload.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) {
    coverLetterFile = file;
    coverLetterStatus.textContent = `Selected: ${file.name} (${(file.size / 1024).toFixed(2)} KB)`;
  }
});

// Authenticate with Google and setup sheet/folder
authBtn.addEventListener('click', async () => {
  try {
    showStatus('Authenticating and setting up...', 'info');
    const token = await authenticate();
    if (!token) {
      showStatus('Authentication failed. Please try again.', 'error');
      return;
    }

    // Always search for existing JobTracker sheets via API (no persistent storage)
    let finalSheetId = null;

    showStatus('Searching for existing JobTracker sheet...', 'info');
    finalSheetId = await findExistingSheet(token);

    if (finalSheetId) {
      sheetIdInput.value = finalSheetId;
      showStatus('Found existing JobTracker sheet! Creating folder...', 'info');
    } else {
      // Create new Google Sheet
      showStatus('No existing sheet found, creating new JobTracker sheet...', 'info');
      finalSheetId = await createGoogleSheet(token);
      if (finalSheetId) {
        sheetIdInput.value = finalSheetId;
        showStatus('JobTracker sheet created! Creating folder...', 'info');
      } else {
        showStatus('Failed to create JobTracker sheet', 'error');
        return;
      }
    }

    // Create Job Tracker folder
    showStatus('Creating Job Tracker folder...', 'info');
    const folderId = await createDriveFolder('Job Tracker', token);
    if (folderId) {
      await chrome.storage.sync.set({ jobTrackerFolderId: folderId });
      showStatus('Setup complete! Sheet and folder created.', 'success');
    } else {
      showStatus('Sheet created but folder creation failed', 'error');
    }
  } catch (error) {
    showStatus('Setup error: ' + error.message, 'error');
  }
});

// Save to Google Sheet
saveBtn.addEventListener('click', async () => {
  try {
    const companyName = companyNameInput.value.trim();
    const jobTitle = jobTitleInput.value.trim();
    const jobDescription = jobDescriptionInput.value.trim();
    const sheetId = sheetIdInput.value.trim();

    if (!companyName) {
      showStatus('Please enter a company name', 'error');
      return;
    }

    if (!jobTitle) {
      showStatus('Please enter a job title', 'error');
      return;
    }

    if (!jobDescription) {
      showStatus('Please enter a job description', 'error');
      return;
    }

    if (!sheetId) {
      showStatus('Please authenticate first to create a sheet', 'error');
      return;
    }

    showStatus('Saving...', 'info');

    // Check if sheet still exists and is not trashed before proceeding
    const token = await authenticate();
    if (!token) {
      showStatus('Authentication required. Please authenticate first.', 'error');
      return;
    }

    const sheetExists = await checkSheetExists(sheetId, token);
    if (!sheetExists) {
      // Clear the invalid sheet ID from input
      sheetIdInput.value = '';
      showStatus('Sheet is no longer available. Please authenticate again to find/create a new sheet.', 'error');
      return;
    }

    // Upload files to Google Drive if selected (using company name as subfolder)
    if (resumeFile) {
      resumeDriveLink = await uploadToDrive(resumeFile, companyName, 'Resume');
    }
    if (coverLetterFile) {
      coverLetterDriveLink = await uploadToDrive(coverLetterFile, companyName, 'Cover Letter');
    }

    // Save to Google Sheet
    await saveToSheet({
      companyName,
      jobTitle,
      jobDescription,
      resumeLink: resumeDriveLink || '',
      coverLetterLink: coverLetterDriveLink || '',
      date: new Date().toLocaleDateString(),
      url: await getCurrentTabUrl()
    }, sheetId);

    showStatus('Successfully saved to Google Sheet!', 'success');
    
    // Clear form
    setTimeout(() => {
      companyNameInput.value = '';
      jobTitleInput.value = '';
      jobDescriptionInput.value = '';
      resumeUpload.value = '';
      coverLetterUpload.value = '';
      resumeStatus.textContent = '';
      coverLetterStatus.textContent = '';
      resumeFile = null;
      coverLetterFile = null;
      resumeDriveLink = null;
      coverLetterDriveLink = null;
    }, 2000);

  } catch (error) {
    showStatus('Error: ' + error.message, 'error');
  }
});

// Helper functions
function showStatus(message, type) {
  statusDiv.textContent = message;
  statusDiv.className = `status-message ${type}`;
  setTimeout(() => {
    statusDiv.textContent = '';
    statusDiv.className = 'status-message';
  }, 5000);
}

async function getCurrentTabUrl() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab.url;
}

async function authenticate() {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive: true }, (token) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(token);
      }
    });
  });
}

async function findExistingSheet(token) {
  try {
    // Search for existing spreadsheet with name starting with "JobTracker"
    const query = encodeURIComponent("name contains 'JobTracker' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false");
    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${query}`,
      {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      }
    );

    if (!response.ok) {
      console.error('Error searching for sheet:', await response.json());
      return null;
    }

    const result = await response.json();
    
    // If found, return the first one
    if (result.files && result.files.length > 0) {
      const sheetId = result.files[0].id;
      console.log('Found existing sheet:', sheetId);
      
      // Get and store the sheet tab name
      const sheetInfo = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}`,
        {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        }
      );
      
      // Sheet tab name is fetched dynamically when needed (no persistent storage)
      
      return sheetId;
    }
    
    return null;
  } catch (error) {
    console.error('Error finding existing sheet:', error);
    return null;
  }
}

async function checkSheetExists(sheetId, token) {
  try {
    // First check if the spreadsheet exists via Sheets API
    const sheetResponse = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}`,
      {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      }
    );

    if (!sheetResponse.ok) {
      return false;
    }

    // Then check if the file is trashed via Drive API
    const driveResponse = await fetch(
      `https://www.googleapis.com/drive/v3/files/${sheetId}?fields=trashed`,
      {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      }
    );

    if (!driveResponse.ok) {
      // If we can't check trash status, assume it's not trashed
      return true;
    }

    const fileData = await driveResponse.json();
    return !fileData.trashed; // Return true only if NOT trashed
  } catch (error) {
    console.error('Error checking sheet existence:', error);
    return false;
  }
}

// Helper function to generate random ID
function generateRandomId() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

async function createGoogleSheet(token) {
  try {
    const randomId = generateRandomId();
    const sheetTitle = `JobTracker-${randomId}`;

    const response = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        properties: {
          title: sheetTitle
        },
        sheets: [{
          properties: {
            title: 'Applications',
            gridProperties: {
              rowCount: 1000,
              columnCount: 8
            }
          }
        }]
      })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error?.message || 'Failed to create sheet');
    }

    const result = await response.json();
    
    // Get the actual sheet name from the created spreadsheet
    const sheetId = result.spreadsheetId;
    const firstSheet = result.sheets && result.sheets[0];
    const actualSheetName = firstSheet ? firstSheet.properties.title : 'Applications';
    
    // Add headers and format
    await ensureSheetHeaders(token, sheetId, actualSheetName);
    
    return sheetId;
  } catch (error) {
    throw new Error('Failed to create Google Sheet: ' + error.message);
  }
}

async function uploadToDrive(file, companyName, fileName = 'Resume') {
  try {
    const token = await authenticate();
    if (!token) {
      throw new Error('Authentication required');
    }

    // Get or create Job Tracker folder
    let jobTrackerFolderId = await chrome.storage.sync.get(['jobTrackerFolderId']);
    if (!jobTrackerFolderId.jobTrackerFolderId) {
      jobTrackerFolderId = await createDriveFolder('Job Tracker', token);
      await chrome.storage.sync.set({ jobTrackerFolderId: jobTrackerFolderId });
    } else {
      jobTrackerFolderId = jobTrackerFolderId.jobTrackerFolderId;
    }

    // Create company subfolder inside Job Tracker
    const companyFolderId = await createDriveFolder(companyName, token, jobTrackerFolderId);
    
    // Read file as base64
    const fileData = await readFileAsBase64(file);

    // Create multipart body for upload
    const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
    const delimiter = '\r\n--' + boundary + '\r\n';
    const closeDelim = '\r\n--' + boundary + '--';

    const metadata = {
      name: file.name,
      parents: [companyFolderId]
    };

    const multipartRequestBody =
      delimiter +
      'Content-Type: application/json\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      'Content-Type: ' + (file.type || 'application/octet-stream') + '\r\n' +
      'Content-Transfer-Encoding: base64\r\n\r\n' +
      fileData +
      closeDelim;

    const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'multipart/related; boundary=' + boundary
      },
      body: multipartRequestBody
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error?.message || 'Failed to upload file');
    }

    const result = await response.json();
    
    // Make file shareable and get link
    await fetch(`https://www.googleapis.com/drive/v3/files/${result.id}/permissions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone'
      })
    });

    return `https://drive.google.com/file/d/${result.id}/view`;
  } catch (error) {
    throw new Error('Failed to upload to Drive: ' + error.message);
  }
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      // Remove data URL prefix (data:application/pdf;base64,)
      const base64 = reader.result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function createDriveFolder(folderName, token, parentFolderId = null) {
  // Build search query
  let query = `name='${folderName.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  if (parentFolderId) {
    query += ` and '${parentFolderId}' in parents`;
  }

  // Check if folder exists
  const searchResponse = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}`,
    {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    }
  );

  const searchResult = await searchResponse.json();
  if (searchResult.files && searchResult.files.length > 0) {
    return searchResult.files[0].id;
  }

  // Create folder if it doesn't exist
  const folderData = {
    name: folderName,
    mimeType: 'application/vnd.google-apps.folder'
  };

  if (parentFolderId) {
    folderData.parents = [parentFolderId];
  }

  const createResponse = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(folderData)
  });

  const folder = await createResponse.json();
  return folder.id;
}

async function getSheetName(sheetId, token) {
  try {
    // Always fetch sheet tab name from API (no persistent storage)
    console.log('Fetching sheet tab name from API for sheet:', sheetId);
    const response = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}`,
      {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      }
    );

    if (response.ok) {
      const data = await response.json();
      console.log('Sheet data received:', data);
      const firstSheet = data.sheets && data.sheets[0];
      if (firstSheet && firstSheet.properties && firstSheet.properties.title) {
        const sheetName = firstSheet.properties.title;
        console.log('Fetched sheet tab name from API:', sheetName);
        return sheetName;
      } else {
        console.warn('No sheet tabs found or no title property');
      }
    } else {
      const errorData = await response.json();
      console.error('Error fetching sheet info:', errorData);
    }

    // If we can't get the name, return null to use first sheet without name
    console.warn('Could not determine sheet tab name, will use first sheet without name');
    return null;
  } catch (error) {
    console.error('Error getting sheet name:', error);
    return null;
  }
}

async function saveToSheet(data, sheetId) {
  try {
    const token = await authenticate();
    if (!token) {
      throw new Error('Authentication required');
    }

    // Get the actual sheet tab name
    const sheetName = await getSheetName(sheetId, token);
    console.log('Sheet tab name for append:', sheetName, 'Type:', typeof sheetName);

    // First, ensure headers exist
    await ensureSheetHeaders(token, sheetId, sheetName);

    // Append data - use actual sheet name or first sheet if name is null
    const values = [[
      data.date,
      data.companyName,
      data.jobTitle,
      data.jobDescription,
      data.resumeLink,
      data.coverLetterLink,
      data.url,
      'applied' // Default status when application is saved
    ]];

    // Build range: use sheet tab name if available and valid, otherwise use first sheet
    // For append, specify the full column range A:H since we have 8 columns
    let range;
    if (sheetName && sheetName !== null && sheetName !== 'null' && sheetName.trim() !== '') {
      // Escape single quotes in sheet name and wrap in single quotes if needed
      const escapedName = sheetName.replace(/'/g, "''");
      // Specify full range A:H for append operation
      range = `'${escapedName}'!A:H`;
    } else {
      // Use column range A:H for first sheet
      range = 'A:H';
    }
    console.log('Using range for append:', range);
    
    // URL encode the range
    const encodedRange = encodeURIComponent(range);
    console.log('Encoded range:', encodedRange);
    
    // The API endpoint format is: /values/{range}:append
    const response = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodedRange}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          values: values
        })
      }
    );

    if (!response.ok) {
      const errorData = await response.json();
      console.error('Sheets API Error:', errorData);
      throw new Error(errorData.error?.message || 'Failed to save to sheet');
    }

    const result = await response.json();
    console.log('Successfully appended to sheet:', result);
  } catch (error) {
    console.error('Error saving to sheet:', error);
    throw new Error('Failed to save to sheet: ' + error.message);
  }
}

async function ensureSheetHeaders(token, sheetId, sheetName = null) {
  // Get sheet tab name if not provided
  if (sheetName === null || sheetName === undefined) {
    sheetName = await getSheetName(sheetId, token);
  }
  
  // Build range: use sheet tab name if available and valid, otherwise use first sheet
  let range;
  if (sheetName && sheetName !== null && sheetName !== 'null' && sheetName.trim() !== '') {
    // Escape single quotes in sheet name and wrap in single quotes if needed
    const escapedName = sheetName.replace(/'/g, "''");
    range = `'${escapedName}'!A1:H1`;
  } else {
    range = 'A1:H1';
  }
  console.log('Checking headers with range:', range);
  
  // URL encode the range properly
  const encodedRange = encodeURIComponent(range);
  console.log('Encoded range for headers check:', encodedRange);
  
  // Check if headers exist - use actual sheet name or first sheet
  const response = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodedRange}`,
    {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    }
  );

  if (!response.ok) {
    const errorData = await response.json();
    console.error('Error checking headers:', errorData);
    throw new Error('Failed to check sheet headers: ' + (errorData.error?.message || 'Unknown error'));
  }

  const result = await response.json();
  
  // If no values or empty, add headers
  if (!result.values || result.values.length === 0) {
    const headers = [['Date', 'Company Name', 'Job Title', 'Job Description', 'Resume Link', 'Cover Letter Link', 'Job URL', 'Status']];
    
    let putRange;
    if (sheetName && sheetName !== null && sheetName !== 'null' && sheetName.trim() !== '') {
      // Escape single quotes in sheet name and wrap in single quotes if needed
      const escapedName = sheetName.replace(/'/g, "''");
      putRange = `'${escapedName}'!A1:H1`;
    } else {
      putRange = 'A1:H1';
    }
    console.log('Setting headers with range:', putRange);
    
    // URL encode the range properly
    const encodedPutRange = encodeURIComponent(putRange);
    console.log('Encoded range for setting headers:', encodedPutRange);
    
    const putResponse = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodedPutRange}?valueInputOption=RAW`,
      {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          values: headers
        })
      }
    );

    if (!putResponse.ok) {
      const errorData = await putResponse.json();
      console.error('Error setting headers:', errorData);
      throw new Error('Failed to set sheet headers: ' + (errorData.error?.message || 'Unknown error'));
    }

    // Format header row
    await formatHeaderRow(token, sheetId);
  }
}

async function formatHeaderRow(token, sheetId) {
  // Make header row bold and add background color
  const requests = [
    {
      repeatCell: {
        range: {
          sheetId: 0,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: 8
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: {
              red: 0.2,
              green: 0.4,
              blue: 0.8
            },
            textFormat: {
              foregroundColor: {
                red: 1.0,
                green: 1.0,
                blue: 1.0
              },
              bold: true
            }
          }
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)'
      }
    },
    // Format Job Description column (D, index 3) with text wrapping
    {
      repeatCell: {
        range: {
          sheetId: 0,
          startRowIndex: 0,
          endRowIndex: 1000, // Apply to all rows
          startColumnIndex: 3,
          endColumnIndex: 4
        },
        cell: {
          userEnteredFormat: {
            wrapStrategy: 'WRAP'
          }
        },
        fields: 'userEnteredFormat(wrapStrategy)'
      }
    },
    // Set column widths for better sheet appearance
    // Date (A, index 0): 100px
    {
      updateDimensionProperties: {
        range: {
          sheetId: 0,
          dimension: 'COLUMNS',
          startIndex: 0,
          endIndex: 1
        },
        properties: {
          pixelSize: 100
        },
        fields: 'pixelSize'
      }
    },
    // Company Name (B, index 1): 150px
    {
      updateDimensionProperties: {
        range: {
          sheetId: 0,
          dimension: 'COLUMNS',
          startIndex: 1,
          endIndex: 2
        },
        properties: {
          pixelSize: 150
        },
        fields: 'pixelSize'
      }
    },
    // Job Title (C, index 2): 200px
    {
      updateDimensionProperties: {
        range: {
          sheetId: 0,
          dimension: 'COLUMNS',
          startIndex: 2,
          endIndex: 3
        },
        properties: {
          pixelSize: 200
        },
        fields: 'pixelSize'
      }
    },
    // Job Description (D, index 3): 300px
    {
      updateDimensionProperties: {
        range: {
          sheetId: 0,
          dimension: 'COLUMNS',
          startIndex: 3,
          endIndex: 4
        },
        properties: {
          pixelSize: 300
        },
        fields: 'pixelSize'
      }
    },
    // Set column width for Resume Link (column E, index 4) to 200 pixels and clip text
    {
      updateDimensionProperties: {
        range: {
          sheetId: 0,
          dimension: 'COLUMNS',
          startIndex: 4,
          endIndex: 5
        },
        properties: {
          pixelSize: 200
        },
        fields: 'pixelSize'
      }
    },
    // Cover Letter Link (F, index 5): 200px with clipping
    {
      updateDimensionProperties: {
        range: {
          sheetId: 0,
          dimension: 'COLUMNS',
          startIndex: 5,
          endIndex: 6
        },
        properties: {
          pixelSize: 200
        },
        fields: 'pixelSize'
      }
    },
    // Job URL (G, index 6): 250px with clipping
    {
      updateDimensionProperties: {
        range: {
          sheetId: 0,
          dimension: 'COLUMNS',
          startIndex: 6,
          endIndex: 7
        },
        properties: {
          pixelSize: 250
        },
        fields: 'pixelSize'
      }
    },
    // Status (H, index 7): 120px
    {
      updateDimensionProperties: {
        range: {
          sheetId: 0,
          dimension: 'COLUMNS',
          startIndex: 7,
          endIndex: 8
        },
        properties: {
          pixelSize: 120
        },
        fields: 'pixelSize'
      }
    },
    // Clip text for Resume Link (E, index 4), Cover Letter Link (F, index 5), and Job URL (G, index 6)
    {
      repeatCell: {
        range: {
          sheetId: 0,
          startRowIndex: 0,
          endRowIndex: 1000, // Apply to all rows
          startColumnIndex: 4,
          endColumnIndex: 7
        },
        cell: {
          userEnteredFormat: {
            wrapStrategy: 'CLIP'
          }
        },
        fields: 'userEnteredFormat(wrapStrategy)'
      }
    },
    // Add dropdown validation to Status column (H, index 7)
    {
      setDataValidation: {
        range: {
          sheetId: 0,
          startRowIndex: 1, // Start from row 1 (skip header)
          endRowIndex: 1000, // Apply to all data rows
          startColumnIndex: 7, // Column H (Status column)
          endColumnIndex: 8
        },
        rule: {
          condition: {
            type: 'ONE_OF_LIST',
            values: [
              { userEnteredValue: 'applied' },
              { userEnteredValue: 'waitlist' },
              { userEnteredValue: 'interview' },
              { userEnteredValue: 'offer' },
              { userEnteredValue: 'rejected' }
            ]
          },
          showCustomUi: true
        }
      }
    }
  ];

  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        requests: requests
      })
    }
  );
}

