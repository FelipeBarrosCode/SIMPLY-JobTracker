// Content script to extract job information from the current page using regex scraping

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extractJobInfo') {
    const jobInfo = extractJobInformation();
    sendResponse({ success: true, ...jobInfo });
  }
  return true; // Keep the message channel open for async response
});

function extractJobInformation() {
  // Get the full HTML content of the page
  const htmlContent = document.documentElement.outerHTML;
  const bodyText = document.body.innerText || document.body.textContent || '';
  
  let companyName = '';
  let jobTitle = '';
  let jobDescription = '';

  // ===== COMPANY NAME EXTRACTION USING REGEX =====
  
  // Pattern 1: Look for JSON-LD structured data with company name
  const jsonLdPattern = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let jsonMatch;
  while ((jsonMatch = jsonLdPattern.exec(htmlContent)) !== null) {
    try {
      const jsonData = JSON.parse(jsonMatch[1]);
      if (jsonData['@type'] === 'JobPosting') {
        if (jsonData.hiringOrganization && jsonData.hiringOrganization.name) {
          companyName = cleanText(jsonData.hiringOrganization.name);
          break;
        }
        if (jsonData.company && jsonData.company.name) {
          companyName = cleanText(jsonData.company.name);
          break;
        }
      }
    } catch (e) {
      // Not valid JSON, continue
    }
  }

  // Pattern 2: Look for meta tags with company/organization name
  if (!companyName) {
    const companyPattern1 = /<meta[^>]*(?:property|name)=["'](?:og:site_name|company|organization|employer)["'][^>]*content=["']([^"']+)["']/gi;
    let match = companyPattern1.exec(htmlContent);
    if (match && match[1]) {
      companyName = cleanText(match[1]);
    }
  }

  // Pattern 3: Look for common company name patterns in HTML
  if (!companyName) {
    const companyPattern2 = /<(?:div|span|p|h[1-6])[^>]*(?:class|id)=["'][^"']*(?:company|employer|organization|hiring[_-]?org)[^"']*["'][^>]*>([^<]{2,100})<\/\1>/gi;
    let match;
    while ((match = companyPattern2.exec(htmlContent)) !== null) {
      const text = stripHTMLTags(match[1]);
      if (text.length > 2 && text.length < 100 && !/job|position|title|description/i.test(text)) {
        companyName = cleanText(text);
        break;
      }
    }
  }

  // Pattern 4: Look for "at [Company]" or "Company:" patterns in text
  if (!companyName) {
    const companyPattern3 = /(?:at|company|employer|organization)[\s:]+([A-Z][A-Za-z0-9\s&.,-]{2,50})/i;
    const match = bodyText.match(companyPattern3);
    if (match && match[1]) {
      companyName = cleanText(match[1].trim());
    }
  }

  // Pattern 5: Extract from URL domain (fallback)
  if (!companyName) {
    try {
      const url = new URL(window.location.href);
      const hostname = url.hostname;
      // Remove www. and common TLDs, get main domain
      const domainParts = hostname.replace(/^www\./, '').split('.');
      if (domainParts.length > 0) {
        const mainDomain = domainParts[0];
        // Capitalize first letter
        companyName = mainDomain.charAt(0).toUpperCase() + mainDomain.slice(1);
      }
    } catch (e) {
      // URL parsing failed
    }
  }

  // ===== JOB TITLE EXTRACTION USING REGEX =====
  
  // Pattern 1: Look for h1/h2 tags with job-related classes/ids
  const titlePattern1 = /<(h1|h2)[^>]*(?:class|id)=["'][^"']*(?:job|title|position|role)[^"']*["'][^>]*>([^<]+)<\/\1>/gi;
  let match = titlePattern1.exec(htmlContent);
  if (match && match[2]) {
    jobTitle = cleanText(match[2]);
  }

  // Pattern 2: Look for data attributes with job title
  if (!jobTitle) {
    const titlePattern2 = /data-(?:testid|cy|qa|id)=["'][^"']*job[^"']*title[^"']*["'][^>]*>([^<]+)/gi;
    match = titlePattern2.exec(htmlContent);
    if (match && match[1]) {
      jobTitle = cleanText(match[1]);
    }
  }

  // Pattern 3: Look for meta tags with job title
  if (!jobTitle) {
    const titlePattern3 = /<meta[^>]*(?:property|name)=["'](?:og:title|title|job-title)["'][^>]*content=["']([^"']+)["']/gi;
    match = titlePattern3.exec(htmlContent);
    if (match && match[1]) {
      jobTitle = cleanText(match[1]);
    }
  }

  // Pattern 4: Look for JSON-LD structured data
  if (!jobTitle) {
    const jsonLdPattern = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let jsonMatch;
    while ((jsonMatch = jsonLdPattern.exec(htmlContent)) !== null) {
      try {
        const jsonData = JSON.parse(jsonMatch[1]);
        if (jsonData['@type'] === 'JobPosting' && jsonData.title) {
          jobTitle = cleanText(jsonData.title);
          break;
        }
      } catch (e) {
        // Not valid JSON, continue
      }
    }
  }

  // Pattern 5: Fallback - look for first h1 or h2 with reasonable length
  if (!jobTitle) {
    const titlePattern5 = /<(h1|h2)[^>]*>([^<]{10,200})<\/\1>/gi;
    match = titlePattern5.exec(htmlContent);
    if (match && match[2]) {
      jobTitle = cleanText(match[2]);
    }
  }

  // ===== JOB DESCRIPTION EXTRACTION USING REGEX =====

  // Pattern 1: Look for div/section with job description classes/ids
  const descPattern1 = /<(div|section|article)[^>]*(?:class|id)=["'][^"']*(?:job|description|detail|content|body)[^"']*["'][^>]*>([\s\S]{200,})<\/\1>/gi;
  let descMatch;
  let bestMatch = { length: 0, text: '' };
  
  while ((descMatch = descPattern1.exec(htmlContent)) !== null) {
    // Strip all HTML and get pure text
    const rawHTML = descMatch[2];
    const text = stripHTMLTags(rawHTML);
    const cleanedText = cleanText(text);
    
    if (cleanedText.length > bestMatch.length && cleanedText.length > 200) {
      bestMatch = { length: cleanedText.length, text: cleanedText };
    }
  }
  if (bestMatch.text) {
    jobDescription = bestMatch.text;
  }

  // Pattern 2: Look for JSON-LD structured data with job description
  if (!jobDescription) {
    const jsonLdPattern = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let jsonMatch;
    while ((jsonMatch = jsonLdPattern.exec(htmlContent)) !== null) {
      try {
        const jsonData = JSON.parse(jsonMatch[1]);
        if (jsonData['@type'] === 'JobPosting') {
          if (jsonData.description) {
            jobDescription = cleanText(jsonData.description);
            break;
          }
          if (jsonData.jobDescription) {
            jobDescription = cleanText(jsonData.jobDescription);
            break;
          }
        }
      } catch (e) {
        // Not valid JSON, continue
      }
    }
  }

  // Pattern 3: Look for common job description patterns in text (pure text only)
  if (!jobDescription) {
    // Get pure text from body (no HTML)
    const pureBodyText = document.body.innerText || document.body.textContent || '';
    
    // Patterns that indicate start of job description
    const descStartPatterns = [
      /(?:job\s+description|about\s+the\s+(?:role|position|job)|position\s+overview|role\s+summary)/i,
      /(?:responsibilities|requirements|qualifications|what\s+you['']ll\s+do)/i
    ];

    for (const pattern of descStartPatterns) {
      const match = pureBodyText.match(new RegExp(pattern.source + '([\\s\\S]{200,5000})', 'i'));
      if (match && match[1]) {
        jobDescription = cleanText(match[1]);
        break;
      }
    }
  }

  // Pattern 4: Extract text between common section markers (pure text only)
  if (!jobDescription) {
    const pureBodyText = document.body.innerText || document.body.textContent || '';
    const sectionPattern = /(?:job\s+description|description|about|overview|details)[\s:]*([\s\S]{200,5000})(?:apply|requirements|qualifications|benefits|salary)/i;
    const match = pureBodyText.match(sectionPattern);
    if (match && match[1]) {
      jobDescription = cleanText(match[1]);
    }
  }

  // Pattern 5: Fallback - extract main content area text (pure text only)
  if (!jobDescription) {
    const mainContent = document.querySelector('main') || 
                       document.querySelector('article') ||
                       document.querySelector('[role="main"]') ||
                       document.body;
    
    if (mainContent) {
      // Clone and remove all unwanted elements
      const clone = mainContent.cloneNode(true);
      const unwanted = clone.querySelectorAll('script, style, noscript, nav, header, footer, aside, .sidebar, .menu, .navigation, .ad, .advertisement, iframe, embed, object, svg, canvas, img, video, audio, button, input, select, textarea, form');
      unwanted.forEach(el => el.remove());
      
      // Get pure text (innerText automatically strips HTML and gets only visible text)
      let text = clone.innerText || clone.textContent || '';
      
      // Clean the text thoroughly
      text = cleanText(text);
      
      // Try to find the most substantial paragraphs
      const paragraphs = text.split(/\n\s*\n/).filter(p => {
        const trimmed = p.trim();
        return trimmed.length > 200 && !/^(click|apply|share|like|follow|subscribe)/i.test(trimmed);
      });
      
      if (paragraphs.length > 0) {
        // Get the longest paragraphs or combine first few substantial ones
        jobDescription = paragraphs.slice(0, 5).join('\n\n');
      } else {
        // If no good paragraphs, use the cleaned text
        jobDescription = text;
      }
    }
  }

  // Clean and limit description
  if (jobDescription) {
    jobDescription = cleanText(jobDescription);
    // Remove very short lines and excessive whitespace
    jobDescription = jobDescription.split('\n')
      .filter(line => line.trim().length > 10)
      .join('\n')
      .replace(/\n{3,}/g, '\n\n');
    
    // Limit length
    if (jobDescription.length > 10000) {
      jobDescription = jobDescription.substring(0, 10000) + '...';
    }
  }

  return {
    companyName: companyName || '',
    jobTitle: jobTitle || '',
    jobDescription: jobDescription || ''
  };
}

// Helper function to extract pure text from HTML (strips all HTML tags)
function extractTextFromHTML(html) {
  if (!html) return '';
  
  // Create a temporary element to parse HTML
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = html;
  
  // Remove all script, style, and other non-content elements
  const unwanted = tempDiv.querySelectorAll('script, style, noscript, iframe, embed, object, svg, canvas, img, video, audio, input, button, select, textarea, form');
  unwanted.forEach(el => el.remove());
  
  // Get pure text content (this automatically strips all HTML tags)
  let text = tempDiv.innerText || tempDiv.textContent || '';
  
  // Additional cleanup: remove any remaining HTML entities
  text = text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&[a-z]+;/gi, ' '); // Remove any other HTML entities
  
  return text;
}

// Helper function to strip HTML tags using regex (for regex-based extraction)
function stripHTMLTags(html) {
  if (!html) return '';
  
  // Remove script and style tags completely (including content)
  let text = html.replace(/<script[\s\S]*?<\/script>/gi, '');
  text = text.replace(/<style[\s\S]*?<\/style>/gi, '');
  text = text.replace(/<noscript[\s\S]*?<\/noscript>/gi, '');
  
  // Remove all HTML tags
  text = text.replace(/<[^>]+>/g, '');
  
  // Decode HTML entities
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = text;
  text = tempDiv.textContent || tempDiv.innerText || '';
  
  return text;
}

// Helper function to clean extracted text (pure text only)
function cleanText(text) {
  if (!text) return '';
  
  // First, ensure no HTML tags remain (strip if any)
  text = stripHTMLTags(text);
  
  // Remove HTML entities
  text = text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&[a-z]+;/gi, ' ');
  
  // Remove special characters and normalize whitespace
  text = text
    .replace(/[\u200B-\u200D\uFEFF]/g, '') // Remove zero-width characters
    .replace(/[\u00A0]/g, ' ')            // Replace non-breaking space with regular space
    .replace(/\s+/g, ' ')                  // Replace multiple spaces with single space
    .replace(/\n{3,}/g, '\n\n')           // Replace multiple newlines with double newline
    .replace(/[ \t]+/g, ' ')              // Replace multiple tabs/spaces
    .trim();
  
  // Remove lines that are too short (likely navigation/menu items)
  const lines = text.split('\n');
  const filteredLines = lines.filter(line => {
    const trimmed = line.trim();
    // Keep lines that are substantial (more than 3 chars) or are part of a paragraph
    return trimmed.length > 3 || trimmed.length === 0;
  });
  
  text = filteredLines.join('\n')
    .replace(/\n{3,}/g, '\n\n')           // Clean up excessive newlines again
    .trim();
  
  return text;
}

