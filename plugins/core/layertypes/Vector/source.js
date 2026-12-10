/**
 * Vector Layer Source Fetcher
 *
 * Custom source.fetch implementation for Vector layers that adds pagination support.
 * When pagination is enabled, automatically fetches all pages from paginated endpoints
 * and renders features progressively as they arrive.
 */

import PaginationRegistry from '../../pagination/registry.js'

// Track pagination loading state for layers
const paginationLoadingState = new Map()

/**
 * Get pagination loading state for a layer
 * @param {string} layerName - Layer name
 * @returns {object|null} Loading state object or null if not loading
 */
export function getPaginationLoadingState(layerUUID) {
    return paginationLoadingState.get(layerUUID) || null
}

/**
 * Check if a layer is currently loading paginated data
 * @param {string} layerName - Layer name
 * @returns {boolean} True if layer is paginating
 */
export function isLayerPaginating(layerUUID) {
    return paginationLoadingState.has(layerUUID)
}

/**
 * Fetch vector layer data with optional pagination
 *
 * @param {object} layerObj - Layer configuration object
 * @param {object} ctx - Source context from LayerCapturer
 * @param {string} ctx.url - Resolved layer URL
 * @param {function} ctx.emit - Function to emit partial results for progressive rendering
 * @param {AbortSignal} ctx.signal - Abort signal for cancellation
 * @param {function} ctx.resolveUrl - Helper to resolve relative URLs
 * @returns {Promise<object|null>} Final GeoJSON or null if using ctx.emit
 */
export async function fetch(layerObj, ctx) {
    const paginationConfig = layerObj.variables?.pagination

    // No pagination configured - return null so core uses its default transport
    if (!paginationConfig?.enabled) {
        return null
    }

    // Debug: Log layer properties to understand structure
    console.log('[Pagination] Layer object:', {
        name: layerObj.name,
        uuid: layerObj.uuid,
        display_name: layerObj.display_name,
        keys: Object.keys(layerObj).slice(0, 10)
    })

    const url = ctx.resolveUrl(ctx.url)
    const maxPages = paginationConfig.maxPages ?? 100 // Default to 100

    try {
        // Fetch first page
        if (ctx.signal?.aborted) return null

        const firstResponse = await globalThis.fetch(url, {
            signal: ctx.signal,
        })

        if (!firstResponse.ok) {
            console.error(
                `[Pagination] Layer ${layerObj.name}: HTTP ${firstResponse.status} on first page`
            )
            return null
        }

        const firstGeojson = await firstResponse.json()

        // Validate GeoJSON structure
        if (!firstGeojson || typeof firstGeojson !== 'object') {
            console.error(
                `[Pagination] Layer ${layerObj.name}: Invalid response (not JSON)`
            )
            return null
        }

        // Collect all features
        const allFeatures = []
        if (firstGeojson.features && Array.isArray(firstGeojson.features)) {
            allFeatures.push(...firstGeojson.features)
        }

        // Emit first page immediately for progressive rendering
        ctx.emit({
            type: 'FeatureCollection',
            features: allFeatures,
        })

        // Get pagination strategy
        const strategy = PaginationRegistry.get(
            paginationConfig.strategy || 'auto',
            url,
            firstGeojson
        )

        // No strategy matched or no more pages - we're done
        if (!strategy || !strategy.hasMore(firstGeojson)) {
            if (allFeatures.length > 0) {
                console.log(
                    `[Pagination] Layer ${layerObj.name}: loaded ${allFeatures.length} features (single page)`
                )
            }
            return null
        }

        console.log(
            `[Pagination] Layer ${layerObj.name}: page 1 loaded (${allFeatures.length} features), fetching more...`
        )

        // Track pagination loading state
        // Use layer UUID for consistency with Legend tool
        const layerUUID = layerObj.uuid || layerObj.name
        paginationLoadingState.set(layerUUID, {
            currentPage: 1,
            totalFeatures: allFeatures.length,
            isLoading: true,
        })

        console.log(
            `[Pagination] Set loading state for ${layerUUID}, dispatching event`
        )

        // Dispatch custom event so Legend can update
        document.dispatchEvent(
            new CustomEvent('paginationStateChanged', {
                detail: { layerUUID: layerUUID },
            })
        )

        // Fetch remaining pages
        let lastResponse = firstGeojson
        let pageNum = 1

        while (
            strategy.hasMore(lastResponse) &&
            (maxPages === 0 || pageNum < maxPages)
        ) {
            if (ctx.signal?.aborted) {
                console.log(
                    `[Pagination] Layer ${layerObj.name}: aborted at page ${pageNum}`
                )
                return null
            }

            const pageUrl = strategy.nextUrl(url, lastResponse, pageNum)

            console.log(
                `[Pagination] Layer ${layerObj.name}: fetching page ${pageNum + 1}...`
            )

            const pageResponse = await globalThis.fetch(pageUrl, {
                signal: ctx.signal,
            })

            if (!pageResponse.ok) {
                console.error(
                    `[Pagination] Layer ${layerObj.name}: HTTP ${pageResponse.status} on page ${pageNum + 1}, stopping pagination`
                )
                break
            }

            const pageGeojson = await pageResponse.json()

            if (
                pageGeojson &&
                pageGeojson.features &&
                Array.isArray(pageGeojson.features)
            ) {
                allFeatures.push(...pageGeojson.features)

                // Update pagination state
                paginationLoadingState.set(layerUUID, {
                    currentPage: pageNum + 1,
                    totalFeatures: allFeatures.length,
                    isLoading: true,
                })

                // Dispatch event for UI updates
                document.dispatchEvent(
                    new CustomEvent('paginationStateChanged', {
                        detail: { layerUUID: layerUUID },
                    })
                )

                // Emit cumulative results after each page
                ctx.emit({
                    type: 'FeatureCollection',
                    features: allFeatures,
                })

                console.log(
                    `[Pagination] Layer ${layerObj.name}: page ${pageNum + 1} loaded (total: ${allFeatures.length} features)`
                )
            } else {
                console.warn(
                    `[Pagination] Layer ${layerObj.name}: page ${pageNum + 1} has invalid structure, stopping pagination`
                )
                break
            }

            lastResponse = pageGeojson
            pageNum++
        }

        if (maxPages > 0 && pageNum >= maxPages) {
            console.warn(
                `[Pagination] Layer ${layerObj.name}: stopped at max pages limit (${maxPages}). Consider increasing if more data exists.`
            )
        }

        console.log(
            `[Pagination] Layer ${layerObj.name}: finished loading ${allFeatures.length} features across ${pageNum} pages`
        )

        // Clear pagination loading state
        paginationLoadingState.delete(layerUUID)

        // Dispatch final event
        document.dispatchEvent(
            new CustomEvent('paginationStateChanged', {
                detail: { layerUUID: layerUUID },
            })
        )

        // Return null because we used ctx.emit for progressive rendering
        return null
    } catch (error) {
        // Clear loading state on error or abort
        const layerUUID = layerObj.uuid || layerObj.name
        paginationLoadingState.delete(layerUUID)
        document.dispatchEvent(
            new CustomEvent('paginationStateChanged', {
                detail: { layerUUID: layerUUID },
            })
        )

        // Don't log abort errors - they're expected when user navigates away
        if (error.name === 'AbortError') {
            console.log(`[Pagination] Layer ${layerObj.name}: fetch aborted`)
            return null
        }

        console.error(
            `[Pagination] Layer ${layerObj.name}: error during pagination`,
            error
        )
        return null
    }
}

export default {
    fetch,
}
