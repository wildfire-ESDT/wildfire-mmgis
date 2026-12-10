# Pagination Strategies

This directory contains pluggable pagination strategies for fetching all pages from paginated vector data endpoints.

## Overview

MMGIS vector layers can now automatically fetch all pages from paginated APIs by enabling pagination in the layer configuration. This system is designed to be extensible - new pagination patterns can be added without modifying core code.

## Available Strategies

### `arcgis-featureserver`

Handles ArcGIS REST API FeatureServer endpoints that use:
- `resultRecordCount` parameter for page size
- `resultOffset` parameter for pagination
- `exceededTransferLimit: true` flag when more results exist

**Example URL:**
```
https://services.arcgis.com/.../FeatureServer/0/query?outFields=*&where=1=1&f=geojson&resultRecordCount=1000
```

## How It Works

1. User enables pagination in Vector layer config (Performance tab)
2. Layer fetches first page from configured URL
3. Pagination registry auto-detects or uses specified strategy
4. Strategy checks if more pages exist via `hasMore(response)`
5. Loop fetches subsequent pages using `nextUrl()` until complete
6. Features render progressively as each page arrives

## Strategy Interface

Each strategy must export an object with:

```javascript
{
  name: string,                              // Unique identifier
  detect: (url, response) => boolean,        // Auto-detect if strategy applies
  hasMore: (response) => boolean,            // Check if more pages exist
  nextUrl: (url, response, pageNum) => string  // Build next page URL
}
```

### `detect(url, response)`

Auto-detection logic. Return `true` if this strategy should handle the given URL/response.

**Parameters:**
- `url` (string): The original request URL
- `response` (object): The first page GeoJSON response

**Returns:** `true` if strategy matches, `false` otherwise

### `hasMore(response)`

Check if more pages are available.

**Parameters:**
- `response` (object): Current page GeoJSON response

**Returns:** `true` if more pages exist, `false` if this is the last page

### `nextUrl(url, response, pageNum)`

Build the URL for the next page.

**Parameters:**
- `url` (string): Original request URL
- `response` (object): Most recent page response (may contain pagination metadata)
- `pageNum` (number): Current page number (0 for first page, 1 for second, etc.)

**Returns:** URL string for the next page

## Adding a New Strategy

1. **Create a new strategy file** in this directory (e.g., `my-api.js`)

```javascript
export default {
    name: 'my-api',
    
    detect(url, response) {
        // Return true if this is your API pattern
        return url.includes('myapi.com') && response?.hasNextPage === true
    },
    
    hasMore(response) {
        // Check your API's pagination indicator
        return response?.hasNextPage === true
    },
    
    nextUrl(url, response, pageNum) {
        // Build next page URL using your API's pattern
        // Could use response.nextPageToken, page number, etc.
        return `${url}&page=${pageNum + 2}`  // pageNum is 0-indexed
    }
}
```

2. **Register it in `registry.js`:**

```javascript
import myApi from './my-api.js'

const strategies = {
    'arcgis-featureserver': arcgisFeatureServer,
    'my-api': myApi,  // Add here
}
```

3. **(Optional) Add to dropdown** in `plugins/core/layertypes/Vector/plugin.json`:

```json
{
  "field": "variables.pagination.strategy",
  "options": ["auto", "arcgis-featureserver", "my-api"]
}
```

## Common Pagination Patterns

### Offset-based (ArcGIS, SQL LIMIT/OFFSET)
- URL: `...?limit=100&offset=0`
- Next: Increment offset by page size
- Indicator: `hasMore: true` or `exceededTransferLimit: true`

### Cursor/Token-based (Many REST APIs)
- URL: `...?pageToken=abc123`
- Next: Use `response.nextPageToken`
- Indicator: `nextPageToken` exists

### Page number (Simple APIs)
- URL: `...?page=1`
- Next: Increment page number
- Indicator: `response.totalPages > currentPage`

### Link header (OGC API - Features, GitHub API)
- Next: Parse `Link: <url>; rel="next"` from response headers
- Note: Requires access to response headers, not just JSON

## Configuration

Users enable pagination in the Configure page under Vector layer → Performance tab:

- **Enable Pagination**: Switch to turn on pagination
- **Pagination Strategy**: 'auto' (recommended) or specific strategy name
- **Max Pages**: Safety limit (default: 100 pages)

## Performance Considerations

- **Progressive rendering**: Features appear as pages load (via `ctx.emit()`)
- **Abort signals**: Pagination stops cleanly when layer is turned off
- **Max pages limit**: Prevents runaway fetching from misconfigured endpoints
- **Console logging**: Progress logged to browser console for debugging

## Troubleshooting

**Pagination not activating:**
- Check "Enable Pagination" is switched on in layer config
- Verify URL returns pagination indicators in response
- Check browser console for `[Pagination]` logs

**Features not appearing:**
- Check Network tab for failed requests
- Verify endpoint returns valid GeoJSON
- Check for CORS errors

**Too many/few pages:**
- Adjust "Max Pages" in layer config
- Check strategy's `hasMore()` logic
- Verify `resultRecordCount` matches server's page size

## Future Enhancements

Potential improvements:
- Parallel page fetching (fetch pages 2-5 simultaneously)
- Resume pagination after browser refresh
- Pagination progress indicator in UI
- Automatic page size optimization
- Support for GraphQL pagination patterns
