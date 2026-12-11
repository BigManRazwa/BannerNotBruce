export const DEFAULT_DISCOUNT_CONFIG = {
  globalSale: {
    enabled: false,
    title: 'Black Friday Sale',
    type: 'percent', // 'percent' | 'fixed'
    value: 20,
    applyToCustom: true,
  },
  itemSales: [],
  presets: [],
  stackPolicy: 'best', // 'best' | 'stack'
}

export function normalizeCouponCode(raw = '') {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9_-]/g, '')
}

export function generateRandomCouponCode(prefix = 'CB') {
  const cleanPrefix = normalizeCouponCode(prefix).slice(0, 6) || 'CB'
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let rand = ''
  for (let i = 0; i < 6; i++) {
    rand += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return `${cleanPrefix}-${rand}`
}

export function formatRpValue(num) {
  return 'Rp ' + Math.max(0, Math.round(Number(num) || 0)).toLocaleString('id-ID')
}

function calcDiscountAmount(basePrice, type, value) {
  const safeBase = Math.max(0, Number(basePrice) || 0)
  const safeVal = Math.max(0, Number(value) || 0)
  if (safeBase <= 0 || safeVal <= 0) return 0
  if (type === 'fixed') {
    return Math.min(safeBase, Math.round(safeVal))
  }
  const pct = Math.min(100, safeVal)
  return Math.min(safeBase, Math.round(safeBase * (pct / 100)))
}

/**
 * Computes any active Global Sale and matching Item Sale discount for a single banner unit.
 */
export function computeUnitSale({
  discountConfig,
  rawUnitPrice,
  sizeObj,
  materialObj,
  isCustom = false,
  customKey = '',
}) {
  const safeUnit = Math.max(0, Number(rawUnitPrice) || 0)
  if (!discountConfig || safeUnit <= 0) {
    return {
      hasSale: false,
      salePerUnit: 0,
      finalUnitPrice: safeUnit,
      saleLabel: '',
      badgeText: '',
      source: 'none',
    }
  }

  const gs = discountConfig.globalSale || {}
  const itemSales = Array.isArray(discountConfig.itemSales) ? discountConfig.itemSales : []
  const stackPolicy = discountConfig.stackPolicy === 'stack' ? 'stack' : 'best'

  // 1. Global Sale
  let globalAmt = 0
  if (gs.enabled && (!isCustom || gs.applyToCustom !== false)) {
    globalAmt = calcDiscountAmount(safeUnit, gs.type, gs.value)
  }

  // 2. Best matching selective / Item Sale
  let bestItemSale = null
  let bestItemAmt = 0
  const sizeId = sizeObj?.id ? String(sizeObj.id) : ''
  const sizeDimKey = sizeObj ? `${sizeObj.w}x${sizeObj.h}` : ''
  const matId = materialObj?.id ? String(materialObj.id) : ''
  const matName = materialObj?.name ? String(materialObj.name) : ''

  for (const rule of itemSales) {
    if (!rule?.enabled) continue
    const targets = Array.isArray(rule.targetIds) ? rule.targetIds.map(String) : []
    if (targets.length === 0) continue

    let matched = false
    if (rule.targetType === 'size' && !isCustom) {
      matched = targets.includes(sizeId) || (sizeDimKey && targets.includes(sizeDimKey))
    } else if (rule.targetType === 'material') {
      matched = (matId && targets.includes(matId)) || (matName && targets.includes(matName))
    } else if (rule.targetType === 'custom_size' && isCustom) {
      matched = customKey && targets.includes(customKey)
    }

    if (!matched) continue
    const amt = calcDiscountAmount(safeUnit, rule.discountType, rule.discountValue)
    if (amt > bestItemAmt) {
      bestItemAmt = amt
      bestItemSale = rule
    }
  }

  if (globalAmt <= 0 && bestItemAmt <= 0) {
    return {
      hasSale: false,
      salePerUnit: 0,
      finalUnitPrice: safeUnit,
      saleLabel: '',
      badgeText: '',
      source: 'none',
    }
  }

  let salePerUnit = 0
  let saleLabel = ''
  let badgeText = ''
  let source = 'none'

  if (stackPolicy === 'stack' && globalAmt > 0 && bestItemAmt > 0) {
    const afterGlobal = Math.max(0, safeUnit - globalAmt)
    const extraFromItem = calcDiscountAmount(afterGlobal, bestItemSale.discountType, bestItemSale.discountValue)
    salePerUnit = Math.min(safeUnit, globalAmt + extraFromItem)
    saleLabel = `${gs.title || 'Global Sale'} + ${bestItemSale.label || 'Promo Item'}`
    const totalPct = Math.round((salePerUnit / safeUnit) * 100)
    badgeText = totalPct > 0 ? `-${totalPct}%` : 'SALE'
    source = 'stack'
  } else if (bestItemAmt >= globalAmt && bestItemAmt > 0) {
    salePerUnit = bestItemAmt
    saleLabel = bestItemSale.label || 'Promo Item'
    badgeText = bestItemSale.discountType === 'percent'
      ? `-${Math.round(bestItemSale.discountValue)}%`
      : `-${formatRpValue(bestItemSale.discountValue)}`
    source = 'item'
  } else {
    salePerUnit = globalAmt
    saleLabel = gs.title || 'Sale'
    badgeText = gs.type === 'percent'
      ? `-${Math.round(gs.value)}%`
      : `-${formatRpValue(gs.value)}`
    source = 'global'
  }

  return {
    hasSale: salePerUnit > 0,
    salePerUnit,
    finalUnitPrice: Math.max(0, safeUnit - salePerUnit),
    saleLabel,
    badgeText,
    source,
  }
}

export function getCouponRemainingQty(coupon) {
  if (!coupon) return 0
  const qty = Math.max(0, Math.round(Number(coupon.qty) || 0))
  const used = Math.max(0, Math.round(Number(coupon.usedCount) || 0))
  return Math.max(0, qty - used)
}

export function hasUserRedeemedCoupon(coupon, user) {
  if (!coupon || !user) return false
  const list = Array.isArray(coupon.redeemedUsers) ? coupon.redeemedUsers : []
  const emailLower = user.email?.toLowerCase() || ''
  return list.some(entry => (
    (user.id && entry.userId === user.id) ||
    (emailLower && entry.email?.toLowerCase() === emailLower)
  ))
}

/**
 * Validates and computes coupon discount for an order.
 *
 * Rules matching requirements:
 * - maxItemsCovered (default 1): max number of items in the order the coupon can cover.
 *   If maxItemsCovered is 2 and customer buys 1 item, it covers 1 item and still consumes 1 coupon qty.
 *   If customer buys 3 items and maxItemsCovered is 1, only 1 item is discounted.
 * - maxRedeemers: how many distinct people can get/claim this coupon via code (0/null = unlimited).
 * - qty / usedCount: total coupon stock remaining across orders.
 * - minPurchase: minimum subtotal required (0/null = any amount).
 * - discountType: 'percent' (%) or 'fixed' (IDR amount e.g. 100000).
 */
export function evaluateCoupon(coupon, { user = null, saleSubtotal = 0, quantity = 1, unitPriceAfterSale = 0 } = {}) {
  if (!coupon) {
    return { valid: false, discountAmount: 0, coveredItems: 0, error: 'Kode kupon tidak ditemukan.' }
  }
  if (coupon.enabled === false) {
    return { valid: false, discountAmount: 0, coveredItems: 0, error: 'Kupon ini sedang dinonaktifkan.' }
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) {
    return { valid: false, discountAmount: 0, coveredItems: 0, error: 'Kupon ini sudah melewati batas berlaku.' }
  }

  const remainingQty = getCouponRemainingQty(coupon)
  if (remainingQty <= 0) {
    return { valid: false, discountAmount: 0, coveredItems: 0, error: 'Kuota pemakaian kupon ini sudah habis.' }
  }

  const maxRedeemers = Math.max(0, Math.round(Number(coupon.maxRedeemers) || 0))
  const redeemersList = Array.isArray(coupon.redeemedUsers) ? coupon.redeemedUsers : []
  const alreadyClaimed = hasUserRedeemedCoupon(coupon, user)
  if (coupon.assignedOnly && !alreadyClaimed) {
    return {
      valid: false,
      discountAmount: 0,
      coveredItems: 0,
      error: 'Kupon ini eksklusif hanya untuk akun pelanggan terpilih.',
    }
  }
  if (maxRedeemers > 0 && !alreadyClaimed && redeemersList.length >= maxRedeemers) {
    return {
      valid: false,
      discountAmount: 0,
      coveredItems: 0,
      error: `Kupon ini sudah mencapai batas penerima (${maxRedeemers} orang).`,
    }
  }

  const minPurchase = Math.max(0, Math.round(Number(coupon.minPurchase) || 0))
  const safeSubtotal = Math.max(0, Math.round(Number(saleSubtotal) || 0))
  if (minPurchase > 0 && safeSubtotal < minPurchase) {
    return {
      valid: false,
      discountAmount: 0,
      coveredItems: 0,
      error: `Minimal belanja ${formatRpValue(minPurchase)} untuk memakai kupon ini.`,
    }
  }

  const safeQty = Math.max(1, Math.round(Number(quantity) || 1))
  const maxItems = Math.max(1, Math.round(Number(coupon.maxItemsCovered) || 1))
  const coveredItems = Math.min(safeQty, maxItems)
  const coveredAmount = Math.max(0, Math.round(Number(unitPriceAfterSale) || 0)) * coveredItems

  let discountAmount = 0
  if (coupon.discountType === 'percent') {
    const pct = Math.max(0, Math.min(100, Number(coupon.discountValue) || 0))
    discountAmount = Math.min(coveredAmount, Math.round(coveredAmount * (pct / 100)))
  } else {
    const fixedAmt = Math.max(0, Math.round(Number(coupon.discountValue) || 0))
    discountAmount = Math.min(coveredAmount, fixedAmt)
  }

  return {
    valid: true,
    coupon,
    coveredItems,
    maxItemsCovered: maxItems,
    remainingQty,
    discountAmount: Math.max(0, Math.min(safeSubtotal, discountAmount)),
    error: '',
  }
}
