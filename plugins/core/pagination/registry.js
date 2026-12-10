/**
 * Pagination Strategy Registry
 *
 * Manages pagination strategies for fetching all pages from paginated endpoints.
 * Strategies are pluggable - new pagination patterns can be added without
 * modifying core code.
 */

import arcgisFeatureServer from './arcgis-featureserver.js'

// Registry of all available strategies
const strategies = {
    'arcgis-featureserver': arcgisFeatureServer,
}

/**
 * Get a pagination strategy by name or auto-detect from URL/response
 *
 * @param {string} strategyName - Strategy name or 'auto' for detection
 * @param {string} url - The request URL
 * @param {object} firstResponse - The first page response for detection
 * @returns {object|null} Strategy object or null if none match
 */
export function get(strategyName, url, firstResponse) {
    // If explicit strategy specified, return it
    if (strategyName && strategyName !== 'auto') {
        const strategy = strategies[strategyName]
        if (!strategy) {
            console.warn(
                `[Pagination] Unknown strategy '${strategyName}', falling back to auto-detection`
            )
            return autoDetect(url, firstResponse)
        }
        return strategy
    }

    // Auto-detect appropriate strategy
    return autoDetect(url, firstResponse)
}

/**
 * Auto-detect which pagination strategy to use
 *
 * @param {string} url - The request URL
 * @param {object} response - The first page response
 * @returns {object|null} Detected strategy or null
 */
function autoDetect(url, response) {
    // Try each strategy's detect() method
    for (const [name, strategy] of Object.entries(strategies)) {
        if (strategy.detect && strategy.detect(url, response)) {
            console.log(`[Pagination] Auto-detected strategy: ${name}`)
            return strategy
        }
    }

    return null
}

/**
 * Register a new pagination strategy
 * (For future extensibility)
 *
 * @param {string} name - Strategy identifier
 * @param {object} strategy - Strategy implementation
 */
export function register(name, strategy) {
    if (!strategy.name || !strategy.hasMore || !strategy.nextUrl) {
        throw new Error(
            `Invalid pagination strategy '${name}': must have name, hasMore(), and nextUrl() methods`
        )
    }
    strategies[name] = strategy
    console.log(`[Pagination] Registered strategy: ${name}`)
}

export default {
    get,
    register,
}
