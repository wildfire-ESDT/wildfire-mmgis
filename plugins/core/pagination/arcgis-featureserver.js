/**
 * ArcGIS FeatureServer Pagination Strategy
 *
 * Handles pagination for ArcGIS REST API FeatureServer endpoints that return
 * paginated GeoJSON results with exceededTransferLimit flag.
 *
 * URL parameters:
 * - resultRecordCount: Max features per page (e.g., 1000)
 * - resultOffset: Starting index for the page (0-based)
 *
 * Response indicators:
 * - exceededTransferLimit: true when more results available
 */

/**
 * Extract resultRecordCount value from URL query parameters
 * @param {string} url - The URL to parse
 * @returns {number} The record count per page, or 1000 as default
 */
function getResultRecordCount(url) {
    try {
        const urlObj = new URL(url, window.location.origin)
        const count = urlObj.searchParams.get('resultRecordCount')
        return count ? parseInt(count, 10) : 1000
    } catch (e) {
        // Fallback regex parsing if URL parsing fails
        const match = url.match(/resultRecordCount=(\d+)/)
        return match ? parseInt(match[1], 10) : 1000
    }
}

/**
 * Update or add a query parameter in a URL
 * @param {string} url - The URL to modify
 * @param {string} param - Parameter name
 * @param {string|number} value - Parameter value
 * @returns {string} Modified URL
 */
function setUrlParameter(url, param, value) {
    try {
        const urlObj = new URL(url, window.location.origin)
        urlObj.searchParams.set(param, value)
        return urlObj.toString()
    } catch (e) {
        // Fallback: regex replacement
        const regex = new RegExp(`([?&])${param}=([^&]*)`, 'g')
        if (regex.test(url)) {
            return url.replace(regex, `$1${param}=${value}`)
        } else {
            const separator = url.includes('?') ? '&' : '?'
            return `${url}${separator}${param}=${value}`
        }
    }
}

export default {
    name: 'arcgis-featureserver',

    /**
     * Auto-detect if this strategy applies to the given URL and response
     * @param {string} url - The request URL
     * @param {object} response - The first page response
     * @returns {boolean} True if this strategy should handle pagination
     */
    detect(url, response) {
        // Check URL pattern for ArcGIS FeatureServer
        if (!/\/FeatureServer\/\d+\//i.test(url)) {
            return false
        }

        // Confirm response indicates pagination is available
        return this.hasMore(response)
    },

    /**
     * Check if more pages are available
     * @param {object} response - GeoJSON response from server
     * @returns {boolean} True if more pages exist
     */
    hasMore(response) {
        // ArcGIS returns exceededTransferLimit at root level
        if (response?.exceededTransferLimit === true) {
            return true
        }

        // Some endpoints might nest it in properties
        if (response?.properties?.exceededTransferLimit === true) {
            return true
        }

        return false
    },

    /**
     * Build URL for the next page
     * @param {string} url - Original URL
     * @param {object} lastResponse - Most recent response
     * @param {number} pageNum - Current page number (0-indexed after first page)
     * @returns {string} URL for next page
     */
    nextUrl(url, lastResponse, pageNum) {
        const recordCount = getResultRecordCount(url)
        const offset = (pageNum + 1) * recordCount

        return setUrlParameter(url, 'resultOffset', offset)
    },
}
