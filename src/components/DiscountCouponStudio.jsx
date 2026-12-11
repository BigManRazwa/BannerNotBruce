import { useState, useEffect, useMemo, useCallback } from 'react'
import Icon from './Icons'
import { useAuth } from '../context/AuthContext'
import { useOrder, formatIDR } from '../context/OrderContext'
import {
  DEFAULT_DISCOUNT_CONFIG,
  computeUnitSale,
  normalizeCouponCode,
  generateRandomCouponCode,
  getCouponRemainingQty,
} from '../lib/discounts'
import { listKnownUsersForCoupons, createUserNotification } from '../lib/support'
import { formatDateTime } from '../lib/orderStatus'

export default function DiscountCouponStudio({
  mode = 'discounts', // 'discounts' | 'coupons'
  showToast,
}) {
  const { user, profile } = useAuth()
  const {
    sizes,
    materials,
    customPrices,
    discountConfig,
    updateDiscountConfig,
    coupons,
    saveCouponsList,
  } = useOrder()

  const actorLabel = profile?.full_name || user?.email || 'Staff'

  // ══════════════════════════════════════════════════════════════════
  // GLOBAL SALE, ITEM SALE & STAFF CUSTOM PRESETS STATE
  // ══════════════════════════════════════════════════════════════════
  const [globalDraft, setGlobalDraft] = useState(
    () => discountConfig?.globalSale || DEFAULT_DISCOUNT_CONFIG.globalSale
  )
  const [stackPolicy, setStackPolicy] = useState(() => discountConfig?.stackPolicy || 'best')
  const [presetNameInput, setPresetNameInput] = useState('')
  const [presetIncludeItems, setPresetIncludeItems] = useState(true)

  useEffect(() => {
    setGlobalDraft(discountConfig?.globalSale || DEFAULT_DISCOUNT_CONFIG.globalSale)
    setStackPolicy(discountConfig?.stackPolicy || 'best')
  }, [discountConfig])

  // Selective / Item Sale builder state
  const [itemLabel, setItemLabel] = useState('')
  const [itemTargetType, setItemTargetType] = useState('size') // 'size' | 'material' | 'custom_size'
  const [itemTargetIds, setItemTargetIds] = useState([])
  const [itemDiscountType, setItemDiscountType] = useState('percent')
  const [itemDiscountValue, setItemDiscountValue] = useState(15)

  const customPriceEntries = useMemo(
    () => Object.entries(customPrices || {}).map(([key, val]) => ({ key, ...val })),
    [customPrices]
  )

  const selectableTargets = useMemo(() => {
    if (itemTargetType === 'material') {
      return materials.map(m => ({
        id: String(m.id || m.name),
        label: m.name,
        sub: m.extra > 0 ? `+${formatIDR(m.extra)}` : 'Material Standar',
      }))
    }
    if (itemTargetType === 'custom_size') {
      return customPriceEntries.map(c => ({
        id: c.key,
        label: `${c.w} × ${c.h} cm`,
        sub: formatIDR(c.price),
      }))
    }
    return sizes
      .filter(s => !s.isCustom)
      .map(s => ({
        id: String(s.id || `${s.w}x${s.h}`),
        label: s.name || `${s.w} × ${s.h} cm`,
        sub: formatIDR(s.price),
      }))
  }, [itemTargetType, sizes, materials, customPriceEntries])

  const handleToggleTargetId = (id) => {
    setItemTargetIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
  }

  const handleSaveGlobalSale = async (e) => {
    e?.preventDefault?.()
    const cleanVal = globalDraft.type === 'percent'
      ? Math.max(0, Math.min(100, Number(globalDraft.value) || 0))
      : Math.max(0, Math.round(Number(globalDraft.value) || 0))
    const nextGlobal = {
      ...globalDraft,
      title: String(globalDraft.title || '').trim() || 'Promo Toko',
      value: cleanVal,
    }
    await updateDiscountConfig({
      ...discountConfig,
      globalSale: nextGlobal,
      stackPolicy,
    })
    showToast?.(
      nextGlobal.enabled
        ? `Global Sale "${nextGlobal.title}" (${nextGlobal.type === 'percent' ? `${cleanVal}%` : formatIDR(cleanVal)}) diaktifkan!`
        : 'Pengaturan Global Sale disimpan (Nonaktif).'
    )
  }

  const handleToggleGlobalInstant = async () => {
    const nextEnabled = !globalDraft.enabled
    const nextGlobal = {
      ...globalDraft,
      enabled: nextEnabled,
      value: globalDraft.type === 'percent'
        ? Math.max(1, Math.min(100, Number(globalDraft.value) || 20))
        : Math.max(1000, Math.round(Number(globalDraft.value) || 25000)),
    }
    setGlobalDraft(nextGlobal)
    await updateDiscountConfig({
      ...discountConfig,
      globalSale: nextGlobal,
      stackPolicy,
    })
    showToast?.(nextEnabled ? `Global Sale "${nextGlobal.title}" DIAKTIFKAN!` : 'Global Sale DIMATIKAN.')
  }

  // Staff-created Custom Discount & Sale Presets
  const savedPresets = Array.isArray(discountConfig?.presets) ? discountConfig.presets : []
  const activeItemSales = Array.isArray(discountConfig?.itemSales) ? discountConfig.itemSales : []

  const handleSaveCustomPreset = async (e) => {
    e?.preventDefault?.()
    const cleanName = presetNameInput.trim() || String(globalDraft.title || '').trim() || `Preset ${savedPresets.length + 1}`
    const cleanVal = globalDraft.type === 'percent'
      ? Math.max(0, Math.min(100, Number(globalDraft.value) || 0))
      : Math.max(0, Math.round(Number(globalDraft.value) || 0))

    const newPreset = {
      id: `preset-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: cleanName,
      globalSale: {
        ...globalDraft,
        title: String(globalDraft.title || '').trim() || cleanName,
        value: cleanVal,
      },
      includeItemSales: Boolean(presetIncludeItems),
      itemSales: presetIncludeItems ? activeItemSales.map(r => ({ ...r })) : [],
      stackPolicy,
      createdBy: actorLabel,
      createdAt: new Date().toISOString(),
    }

    await updateDiscountConfig({
      ...discountConfig,
      presets: [newPreset, ...savedPresets],
    })
    setPresetNameInput('')
    showToast?.(`Preset "${cleanName}" tersimpan! Klik kapan saja untuk menerapkan.`)
  }

  const handleApplyPreset = async (preset) => {
    const nextGlobal = {
      ...(preset.globalSale || DEFAULT_DISCOUNT_CONFIG.globalSale),
      enabled: preset.globalSale?.enabled !== false && (Number(preset.globalSale?.value) || 0) > 0,
    }
    const nextItemSales = preset.includeItemSales
      ? (Array.isArray(preset.itemSales) ? preset.itemSales.map(r => ({ ...r })) : [])
      : activeItemSales

    setGlobalDraft(nextGlobal)
    setStackPolicy(preset.stackPolicy || stackPolicy)

    await updateDiscountConfig({
      ...discountConfig,
      globalSale: nextGlobal,
      itemSales: nextItemSales,
      stackPolicy: preset.stackPolicy || stackPolicy,
    })
    showToast?.(`Preset "${preset.name}" diterapkan ke website!`)
  }

  const handleDeletePreset = async (presetId, name) => {
    const nextPresets = savedPresets.filter(p => p.id !== presetId)
    await updateDiscountConfig({
      ...discountConfig,
      presets: nextPresets,
    })
    showToast?.(`Preset "${name}" dihapus.`)
  }

  const handleAddItemSale = async (e) => {
    e.preventDefault()
    if (itemTargetIds.length === 0) {
      showToast?.('Pilih minimal 1 ukuran/material target terlebih dahulu.', 'danger')
      return
    }
    const val = itemDiscountType === 'percent'
      ? Math.max(1, Math.min(100, Number(itemDiscountValue) || 10))
      : Math.max(1000, Math.round(Number(itemDiscountValue) || 10000))

    const newRule = {
      id: `sale-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      enabled: true,
      label: itemLabel.trim() || 'Promo Item Spesial',
      targetType: itemTargetType,
      targetIds: [...itemTargetIds],
      discountType: itemDiscountType,
      discountValue: val,
      updatedBy: actorLabel,
      createdAt: new Date().toISOString(),
    }

    await updateDiscountConfig({
      ...discountConfig,
      itemSales: [newRule, ...activeItemSales],
    })
    setItemLabel('')
    setItemTargetIds([])
    showToast?.(`Sale item "${newRule.label}" ditambahkan & aktif!`)
  }

  const handleToggleItemSale = async (ruleId) => {
    const next = activeItemSales.map(r => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r))
    await updateDiscountConfig({ ...discountConfig, itemSales: next })
    showToast?.('Status sale item diperbarui.')
  }

  const handleDeleteItemSale = async (ruleId) => {
    const next = activeItemSales.filter(r => r.id !== ruleId)
    await updateDiscountConfig({ ...discountConfig, itemSales: next })
    showToast?.('Aturan sale item dihapus.')
  }

  // ══════════════════════════════════════════════════════════════════
  // GENERATE COUPON & DIRECT DATABASE USER GRANT STATE
  // ══════════════════════════════════════════════════════════════════
  const [couponCodeInput, setCouponCodeInput] = useState(() => generateRandomCouponCode('PROMO'))
  const [couponDesc, setCouponDesc] = useState('')
  const [couponDiscountType, setCouponDiscountType] = useState('fixed') // 'percent' | 'fixed'
  const [couponDiscountValue, setCouponDiscountValue] = useState(100000)
  const [maxItemsCovered, setMaxItemsCovered] = useState(1) // default 1
  const [maxRedeemers, setMaxRedeemers] = useState('') // blank = unlimited
  const [couponQty, setCouponQty] = useState(10)
  const [minPurchase, setMinPurchase] = useState('') // blank = any
  const [batchUnique, setBatchUnique] = useState(false)
  const [expiresDate, setExpiresDate] = useState('')
  const [couponSearch, setCouponSearch] = useState('')

  // Direct DB user grant options
  const [grantMode, setGrantMode] = useState('public') // 'public' | 'direct_users'
  const [dbUsers, setDbUsers] = useState([])
  const [loadingDbUsers, setLoadingDbUsers] = useState(false)
  const [hasAuthRpc, setHasAuthRpc] = useState(true)
  const [userSearch, setUserSearch] = useState('')
  const [selectedUserKeys, setSelectedUserKeys] = useState([]) // userId or email lowercase
  const [manualGrantEmail, setManualGrantEmail] = useState('')
  const [exclusiveToSelected, setExclusiveToSelected] = useState(true)
  const [notifyAssignedUsers, setNotifyAssignedUsers] = useState(true)
  const [sendingExistingId, setSendingExistingId] = useState(null)

  const loadDbUsers = useCallback(async () => {
    setLoadingDbUsers(true)
    try {
      const { users, hasAuthRpc: rpcOk } = await listKnownUsersForCoupons()
      setDbUsers(users)
      setHasAuthRpc(rpcOk)
    } catch { /* ignore */ }
    finally {
      setLoadingDbUsers(false)
    }
  }, [])

  useEffect(() => {
    if (mode === 'coupons') {
      loadDbUsers()
    }
  }, [mode, loadDbUsers])

  const userKeyOf = (u) => u.userId || u.email?.toLowerCase()

  const filteredDbUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase()
    if (!q) return dbUsers
    return dbUsers.filter(u => (
      u.email?.toLowerCase().includes(q) ||
      u.fullName?.toLowerCase().includes(q)
    ))
  }, [dbUsers, userSearch])

  const selectedUserObjects = useMemo(
    () => dbUsers.filter(u => selectedUserKeys.includes(userKeyOf(u))),
    [dbUsers, selectedUserKeys]
  )

  const toggleSelectDbUser = (u) => {
    const k = userKeyOf(u)
    setSelectedUserKeys(prev => (prev.includes(k) ? prev.filter(x => x !== k) : [...prev, k]))
  }

  const handleAddManualEmail = () => {
    const clean = manualGrantEmail.trim().toLowerCase()
    if (!clean || !clean.includes('@')) {
      showToast?.('Masukkan alamat email pelanggan yang valid.', 'danger')
      return
    }
    const existing = dbUsers.find(u => u.email?.toLowerCase() === clean)
    if (existing) {
      const k = userKeyOf(existing)
      if (!selectedUserKeys.includes(k)) setSelectedUserKeys(prev => [...prev, k])
    } else {
      const synthetic = {
        userId: null,
        email: clean,
        fullName: clean.split('@')[0],
        lastSeenAt: null,
        source: 'manual',
      }
      setDbUsers(prev => [synthetic, ...prev])
      setSelectedUserKeys(prev => [clean, ...prev])
    }
    setManualGrantEmail('')
  }

  const sendCouponNotifications = async (targetUsers, couponSummary) => {
    const deliverable = targetUsers.filter(u => u.userId)
    if (deliverable.length === 0) return 0
    let sent = 0
    for (const u of deliverable) {
      try {
        await createUserNotification({
          userId: u.userId,
          type: 'sale_promo',
          title: `Kupon Diskon Spesial: ${couponSummary.code}`,
          message: `Selamat! Anda mendapat voucher ${couponSummary.discountText}. Langsung pakai kode ${couponSummary.code} di halaman Checkout!`,
          link: '/checkout',
          meta: { couponCode: couponSummary.code },
          createdBy: user?.id || null,
        })
        sent++
      } catch { /* ignore if notifications table missing */ }
    }
    return sent
  }

  const buildRedeemedEntries = (targets) => targets.map(u => ({
    userId: u.userId || null,
    email: u.email || '',
    fullName: u.fullName || '',
    claimedAt: new Date().toISOString(),
    grantedBy: actorLabel,
    usesCount: 0,
  }))

  const handleCreateCoupon = async (e) => {
    e.preventDefault()
    const val = couponDiscountType === 'percent'
      ? Math.max(1, Math.min(100, Number(couponDiscountValue) || 10))
      : Math.max(1000, Math.round(Number(couponDiscountValue) || 10000))
    const cleanMaxItems = Math.max(1, Math.round(Number(maxItemsCovered) || 1))
    const cleanMaxRedeemers = maxRedeemers === '' ? 0 : Math.max(0, Math.round(Number(maxRedeemers) || 0))
    const cleanQty = Math.max(1, Math.round(Number(couponQty) || 1))
    const cleanMinPurchase = minPurchase === '' ? 0 : Math.max(0, Math.round(Number(minPurchase) || 0))
    const cleanExpires = expiresDate ? new Date(`${expiresDate}T23:59:59`).toISOString() : null

    const isDirect = grantMode === 'direct_users'
    if (isDirect && selectedUserObjects.length === 0) {
      showToast?.('Pilih minimal 1 akun pelanggan dari database untuk diberikan kupon.', 'danger')
      return
    }

    const existingList = Array.isArray(coupons) ? coupons : []
    const basePrefix = normalizeCouponCode(couponCodeInput) || 'CB'
    const discLabel = couponDiscountType === 'percent' ? `${val}% OFF` : `${formatIDR(val)} OFF`

    // Option A: Batch unique 1-per-user when granting directly OR 1-per-qty in batch mode
    if (isDirect && batchUnique) {
      const created = []
      const existingCodes = new Set(existingList.map(c => normalizeCouponCode(c.code)))
      const notifTargets = []
      for (let i = 0; i < selectedUserObjects.length; i++) {
        const targetUser = selectedUserObjects[i]
        let codeCandidate = generateRandomCouponCode(basePrefix)
        while (existingCodes.has(codeCandidate)) {
          codeCandidate = generateRandomCouponCode(basePrefix)
        }
        existingCodes.add(codeCandidate)
        created.push({
          id: `cpn-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          code: codeCandidate,
          description: couponDesc.trim() || `Kupon Khusus (${targetUser.fullName || targetUser.email})`,
          enabled: true,
          discountType: couponDiscountType,
          discountValue: val,
          maxItemsCovered: cleanMaxItems,
          maxRedeemers: 1,
          assignedOnly: Boolean(exclusiveToSelected),
          qty: cleanQty,
          usedCount: 0,
          redeemedUsers: buildRedeemedEntries([targetUser]),
          minPurchase: cleanMinPurchase,
          expiresAt: cleanExpires,
          createdBy: actorLabel,
          createdAt: new Date().toISOString(),
        })
        notifTargets.push({ targetUser, code: codeCandidate })
      }
      await saveCouponsList([...created, ...existingList])
      if (notifyAssignedUsers) {
        for (const item of notifTargets) {
          await sendCouponNotifications([item.targetUser], { code: item.code, discountText: discLabel })
        }
      }
      setCouponCodeInput(generateRandomCouponCode('PROMO'))
      setCouponDesc('')
      showToast?.(`${created.length} kupon unik digenerate & langsung dikirim ke ${selectedUserObjects.length} akun pelanggan!`)
      return
    }

    if (!isDirect && batchUnique && cleanQty > 1) {
      const count = Math.min(100, cleanQty)
      const created = []
      const existingCodes = new Set(existingList.map(c => normalizeCouponCode(c.code)))
      for (let i = 0; i < count; i++) {
        let codeCandidate = generateRandomCouponCode(basePrefix)
        while (existingCodes.has(codeCandidate)) {
          codeCandidate = generateRandomCouponCode(basePrefix)
        }
        existingCodes.add(codeCandidate)
        created.push({
          id: `cpn-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          code: codeCandidate,
          description: couponDesc.trim() || `Voucher Unik (${cleanMaxItems} item)`,
          enabled: true,
          discountType: couponDiscountType,
          discountValue: val,
          maxItemsCovered: cleanMaxItems,
          maxRedeemers: cleanMaxRedeemers || 1,
          assignedOnly: false,
          qty: 1,
          usedCount: 0,
          redeemedUsers: [],
          minPurchase: cleanMinPurchase,
          expiresAt: cleanExpires,
          createdBy: actorLabel,
          createdAt: new Date().toISOString(),
        })
      }
      await saveCouponsList([...created, ...existingList])
      setCouponCodeInput(generateRandomCouponCode('PROMO'))
      setCouponDesc('')
      showToast?.(`${created.length} kode kupon unik berhasil digenerate!`)
      return
    }

    const finalCode = normalizeCouponCode(couponCodeInput)
    if (!finalCode) {
      showToast?.('Masukkan atau acak kode kupon terlebih dahulu.', 'danger')
      return
    }
    if (existingList.some(c => normalizeCouponCode(c.code) === finalCode)) {
      showToast?.(`Kode kupon "${finalCode}" sudah ada. Gunakan kode lain.`, 'danger')
      return
    }

    const initialRedeemers = isDirect ? buildRedeemedEntries(selectedUserObjects) : []
    const resolvedMaxRedeemers = isDirect
      ? (exclusiveToSelected ? selectedUserObjects.length : cleanMaxRedeemers)
      : cleanMaxRedeemers

    const newCoupon = {
      id: `cpn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: finalCode,
      description: couponDesc.trim() || (
        couponDiscountType === 'percent'
          ? `Diskon ${val}% (Maks ${cleanMaxItems} item)`
          : `Potongan ${formatIDR(val)} (Maks ${cleanMaxItems} item)`
      ),
      enabled: true,
      discountType: couponDiscountType,
      discountValue: val,
      maxItemsCovered: cleanMaxItems,
      maxRedeemers: resolvedMaxRedeemers,
      assignedOnly: Boolean(isDirect && exclusiveToSelected),
      qty: cleanQty,
      usedCount: 0,
      redeemedUsers: initialRedeemers,
      minPurchase: cleanMinPurchase,
      expiresAt: cleanExpires,
      createdBy: actorLabel,
      createdAt: new Date().toISOString(),
    }

    await saveCouponsList([newCoupon, ...existingList])

    let sentCount = 0
    if (isDirect && notifyAssignedUsers) {
      sentCount = await sendCouponNotifications(selectedUserObjects, {
        code: finalCode,
        discountText: discLabel,
      })
    }

    setCouponCodeInput(generateRandomCouponCode('CB'))
    setCouponDesc('')
    if (isDirect) {
      showToast?.(
        `Kupon "${finalCode}" diberikan ke ${selectedUserObjects.length} akun` +
        (sentCount > 0 ? ` (+ ${sentCount} notifikasi dikirim)!` : '!')
      )
    } else {
      showToast?.(`Kupon "${finalCode}" berhasil dibuat & siap digunakan pelanggan!`)
    }
  }

  // Grant an ALREADY existing coupon directly to selected user(s)
  const handleGrantExistingCoupon = async (couponObj) => {
    if (selectedUserObjects.length === 0) {
      showToast?.('Pilih akun pelanggan di daftar kiri atas ("Berikan Langsung ke Akun User") lalu klik tombol ini lagi.', 'danger')
      setGrantMode('direct_users')
      return
    }
    const existingList = Array.isArray(couponObj.redeemedUsers) ? couponObj.redeemedUsers : []
    const toAdd = selectedUserObjects.filter(u => !existingList.some(r => (
      (u.userId && r.userId === u.userId) || (u.email && r.email?.toLowerCase() === u.email.toLowerCase())
    )))
    if (toAdd.length === 0) {
      showToast?.('Semua akun yang dipilih sudah memiliki kupon ini.')
      return
    }

    const nextList = coupons.map(c => {
      if (c.id !== couponObj.id) return c
      const nextRedeemers = [...existingList, ...buildRedeemedEntries(toAdd)]
      const nextMaxRed = c.assignedOnly ? nextRedeemers.length : c.maxRedeemers
      return { ...c, redeemedUsers: nextRedeemers, maxRedeemers: nextMaxRed }
    })
    await saveCouponsList(nextList)

    const discLabel = couponObj.discountType === 'percent'
      ? `${couponObj.discountValue}% OFF`
      : `${formatIDR(couponObj.discountValue)} OFF`
    if (notifyAssignedUsers) {
      await sendCouponNotifications(toAdd, { code: couponObj.code, discountText: discLabel })
    }
    setSendingExistingId(null)
    showToast?.(`Kupon #${couponObj.code} langsung diberikan ke ${toAdd.length} akun pelanggan!`)
  }

  const handleToggleCoupon = async (id) => {
    const next = coupons.map(c => (c.id === id ? { ...c, enabled: c.enabled === false } : c))
    await saveCouponsList(next)
    showToast?.('Status kupon diperbarui.')
  }

  const handleRestockCoupon = async (id, delta) => {
    const next = coupons.map(c => (
      c.id === id ? { ...c, qty: Math.max((Number(c.usedCount) || 0) + 1, (Number(c.qty) || 0) + delta) } : c
    ))
    await saveCouponsList(next)
    showToast?.(`Qty kupon ditambah +${delta}.`)
  }

  const handleDeleteCoupon = async (id, code) => {
    const next = coupons.filter(c => c.id !== id)
    await saveCouponsList(next)
    showToast?.(`Kupon #${code} dihapus.`)
  }

  const handleCopyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code)
      showToast?.(`Kode "${code}" disalin ke clipboard!`)
    } catch {
      showToast?.(`Kode kupon: ${code}`)
    }
  }

  const filteredCoupons = useMemo(() => {
    const q = couponSearch.trim().toLowerCase()
    const list = Array.isArray(coupons) ? coupons : []
    if (!q) return list
    return list.filter(c => (
      c.code?.toLowerCase().includes(q) ||
      c.description?.toLowerCase().includes(q) ||
      c.createdBy?.toLowerCase().includes(q) ||
      (c.redeemedUsers || []).some(r => r.email?.toLowerCase().includes(q) || r.fullName?.toLowerCase().includes(q))
    ))
  }, [coupons, couponSearch])

  const targetDisplayName = (rule) => {
    const ids = rule.targetIds || []
    if (rule.targetType === 'material') {
      return ids.map(id => materials.find(m => String(m.id) === id)?.name || id)
    }
    if (rule.targetType === 'size') {
      return ids.map(id => sizes.find(s => String(s.id) === id || `${s.w}x${s.h}` === id)?.name || id)
    }
    return ids.map(id => `${id.replace('x', ' × ')} cm`)
  }

  // ══════════════════════════════════════════════════════════════════
  // RENDER: GLOBAL SALE, STAFF CUSTOM PRESETS & SELECTIVE ITEM SALES
  // ══════════════════════════════════════════════════════════════════
  if (mode === 'discounts') {
    return (
      <div className="admin-clean-split">
        {/* LEFT: Global Sale & Staff Custom Sale Presets */}
        <div className="admin-cms-card">
          <div className="admin-cms-card-head">
            <div>
              <h3><Icon name="tag" size="sm" /> Global Sale &amp; Preset Tim</h3>
              <p>Aktifkan promo toko serentak atau simpan konfigurasi diskon sebagai Preset agar staff bisa memakainya lagi.</p>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${globalDraft.enabled ? 'btn-green' : 'btn-secondary'}`}
              onClick={handleToggleGlobalInstant}
            >
              {globalDraft.enabled ? '✓ Global Sale AKTIF' : 'Sedang Nonaktif'}
            </button>
          </div>

          {/* Staff-Created Presets Section (replaces static presets) */}
          <div className="staff-preset-box">
            <div className="staff-preset-head">
              <strong>Preset Diskon &amp; Sale ({savedPresets.length})</strong>
              <span>Klik preset untuk langsung menerapkan pengaturan sale.</span>
            </div>

            {savedPresets.length === 0 ? (
              <div className="staff-preset-empty">
                Belum ada preset buatan tim. Atur diskon di bawah lalu simpan dengan tombol <strong>+ Simpan Preset</strong>.
              </div>
            ) : (
              <div className="staff-preset-grid">
                {savedPresets.map(p => {
                  const g = p.globalSale || {}
                  const discSummary = g.enabled !== false && Number(g.value) > 0
                    ? (g.type === 'percent' ? `-${g.value}%` : `-${formatIDR(g.value)}`)
                    : 'Nonaktif'
                  const itemsCount = Array.isArray(p.itemSales) ? p.itemSales.length : 0
                  return (
                    <div key={p.id} className="staff-preset-chip">
                      <button
                        type="button"
                        className="staff-preset-apply"
                        onClick={() => handleApplyPreset(p)}
                        title={`Terapkan preset ${p.name}`}
                      >
                        <strong>{p.name}</strong>
                        <span>
                          {discSummary}
                          {itemsCount > 0 ? ` + ${itemsCount} item` : ''}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="staff-preset-del"
                        onClick={() => handleDeletePreset(p.id, p.name)}
                        title="Hapus preset"
                        aria-label={`Hapus preset ${p.name}`}
                      >
                        <Icon name="x" size="sm" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}

            <div className="staff-preset-save-row">
              <input
                type="text"
                className="form-input"
                placeholder="Nama preset baru (mis. Black Friday / Selasa Hemat)..."
                value={presetNameInput}
                onChange={e => setPresetNameInput(e.target.value)}
                maxLength={50}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleSaveCustomPreset}>
                <Icon name="plus" size="sm" /> Simpan Preset
              </button>
            </div>
            {activeItemSales.length > 0 && (
              <label className="staff-preset-include-check">
                <input
                  type="checkbox"
                  checked={presetIncludeItems}
                  onChange={e => setPresetIncludeItems(e.target.checked)}
                />
                <span>Sertakan {activeItemSales.length} aturan Sale Item saat ini ke dalam preset</span>
              </label>
            )}
          </div>

          <form onSubmit={handleSaveGlobalSale} className="admin-cms-form">
            <div className="admin-cms-field">
              <label>Nama Event / Label Sale</label>
              <input
                type="text"
                placeholder="Contoh: Black Friday Sale"
                value={globalDraft.title || ''}
                onChange={e => setGlobalDraft(p => ({ ...p, title: e.target.value }))}
                maxLength={60}
              />
            </div>

            <div className="admin-cms-row-2">
              <div className="admin-cms-field">
                <label>Tipe Potongan</label>
                <select
                  className="form-input"
                  value={globalDraft.type || 'percent'}
                  onChange={e => setGlobalDraft(p => ({ ...p, type: e.target.value }))}
                >
                  <option value="percent">Persentase (%)</option>
                  <option value="fixed">Potongan Tetap (Rp / IDR)</option>
                </select>
              </div>

              <div className="admin-cms-field">
                <label>{globalDraft.type === 'fixed' ? 'Nominal Diskon (Rp)' : 'Besar Diskon (%)'}</label>
                <input
                  type="number"
                  min={1}
                  max={globalDraft.type === 'percent' ? 100 : undefined}
                  step={globalDraft.type === 'percent' ? 1 : 1000}
                  value={globalDraft.value ?? 20}
                  onChange={e => setGlobalDraft(p => ({ ...p, value: e.target.value }))}
                />
              </div>
            </div>

            <div className="admin-cms-row-2">
              <label className={`admin-perm-compact-card ${globalDraft.enabled ? 'checked' : ''}`} style={{ gridColumn: 'span 1' }}>
                <input
                  type="checkbox"
                  checked={Boolean(globalDraft.enabled)}
                  onChange={e => setGlobalDraft(p => ({ ...p, enabled: e.target.checked }))}
                />
                <div>
                  <strong>Aktifkan Global Sale Sekarang</strong>
                  <span>Langsung tampil &amp; potong harga di website.</span>
                </div>
              </label>

              <label className={`admin-perm-compact-card ${globalDraft.applyToCustom !== false ? 'checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={globalDraft.applyToCustom !== false}
                  onChange={e => setGlobalDraft(p => ({ ...p, applyToCustom: e.target.checked }))}
                />
                <div>
                  <strong>Ikutkan Ukuran Custom</strong>
                  <span>Terapkan ke ukuran custom yang sudah ada harga.</span>
                </div>
              </label>
            </div>

            <div className="admin-cms-field">
              <label>Jika Global Sale &amp; Sale Item Bertemu di Produk yang Sama</label>
              <select
                className="form-input"
                value={stackPolicy}
                onChange={e => setStackPolicy(e.target.value)}
              >
                <option value="best">Ambil Diskon Terbesar (Tidak Ditumpuk)</option>
                <option value="stack">Gabungkan Global Sale + Sale Item</option>
              </select>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              <Icon name="check" size="sm" /> Simpan Global Sale
            </button>
          </form>

          {/* Live Catalog Pricing Impact Table */}
          <div className="discount-live-preview">
            <div className="discount-live-head">
              <strong>Preview Harga Katalog Saat Ini</strong>
              <span>Otomatis terlihat pelanggan di Beranda &amp; Checkout</span>
            </div>
            <div className="discount-live-rows">
              {sizes.filter(s => !s.isCustom).slice(0, 8).map(sz => {
                const sale = computeUnitSale({
                  discountConfig: {
                    ...discountConfig,
                    globalSale: globalDraft,
                    stackPolicy,
                  },
                  rawUnitPrice: sz.price,
                  sizeObj: sz,
                })
                return (
                  <div key={sz.id || sz.name} className="discount-live-row">
                    <span>{sz.name}</span>
                    <div>
                      {sale.hasSale ? (
                        <>
                          <del>{formatIDR(sz.price)}</del>
                          <strong>{formatIDR(sale.finalUnitPrice)}</strong>
                          <span className="badge badge-sm badge-green">{sale.badgeText}</span>
                        </>
                      ) : (
                        <strong>{formatIDR(sz.price)}</strong>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* RIGHT: Item / Selective Sales (e.g. Random Tuesday Deal) */}
        <div className="admin-cms-card">
          <div className="admin-cms-card-head">
            <div>
              <h3><Icon name="zap" size="sm" /> Sale Item Tertentu (Random Day Deal)</h3>
              <p>Atur promo khusus untuk ukuran banner atau material tertentu saja tanpa mendiskon seluruh toko.</p>
            </div>
            <span className="admin-subtle-pill">{activeItemSales.length} Aturan</span>
          </div>

          <form onSubmit={handleAddItemSale} className="admin-cms-form" style={{ marginBottom: 18 }}>
            <div className="admin-cms-row-2">
              <div className="admin-cms-field">
                <label>Nama Promo Item</label>
                <input
                  type="text"
                  placeholder="Contoh: Tuesday Flash Deal"
                  value={itemLabel}
                  onChange={e => setItemLabel(e.target.value)}
                  maxLength={60}
                />
              </div>
              <div className="admin-cms-field">
                <label>Target Kategori Item</label>
                <select
                  className="form-input"
                  value={itemTargetType}
                  onChange={e => {
                    setItemTargetType(e.target.value)
                    setItemTargetIds([])
                  }}
                >
                  <option value="size">Ukuran Banner Tertentu</option>
                  <option value="material">Material / Substrat Tertentu</option>
                  <option value="custom_size">Ukuran Custom Terdaftar</option>
                </select>
              </div>
            </div>

            <div className="admin-cms-field">
              <label>Pilih Item yang Mendapat Sale ({itemTargetIds.length} dipilih)</label>
              {selectableTargets.length === 0 ? (
                <div className="admin-cms-empty" style={{ padding: 14 }}>
                  Belum ada item di kategori target ini.
                </div>
              ) : (
                <div className="discount-target-chips">
                  {selectableTargets.map(t => {
                    const picked = itemTargetIds.includes(t.id)
                    return (
                      <button
                        key={t.id}
                        type="button"
                        className={`discount-target-chip ${picked ? 'selected' : ''}`}
                        onClick={() => handleToggleTargetId(t.id)}
                      >
                        <strong>{t.label}</strong>
                        <span>{t.sub}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="admin-cms-row-2">
              <div className="admin-cms-field">
                <label>Jenis Diskon Item</label>
                <select
                  className="form-input"
                  value={itemDiscountType}
                  onChange={e => setItemDiscountType(e.target.value)}
                >
                  <option value="percent">Persentase (%)</option>
                  <option value="fixed">Potongan Tetap (Rp / pcs)</option>
                </select>
              </div>
              <div className="admin-cms-field">
                <label>{itemDiscountType === 'fixed' ? 'Potongan per pcs (Rp)' : 'Persentase Diskon (%)'}</label>
                <input
                  type="number"
                  min={1}
                  max={itemDiscountType === 'percent' ? 100 : undefined}
                  step={itemDiscountType === 'percent' ? 1 : 1000}
                  value={itemDiscountValue}
                  onChange={e => setItemDiscountValue(e.target.value)}
                />
              </div>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              <Icon name="plus" size="sm" /> Tambahkan Sale Item Tertentu
            </button>
          </form>

          {activeItemSales.length === 0 ? (
            <div className="admin-cms-empty">
              Belum ada diskon per item tertentu. Gunakan form di atas untuk membuat promo item (mis. Tuesday Sale).
            </div>
          ) : (
            <div className="admin-staff-list">
              {activeItemSales.map(rule => (
                <div key={rule.id} className={`admin-staff-item ${rule.enabled ? '' : 'suspended'}`}>
                  <div className="admin-staff-top">
                    <div>
                      <div className="admin-staff-name">
                        <strong>{rule.label}</strong>
                        <span className="badge badge-sm badge-purple">
                          {rule.discountType === 'percent'
                            ? `-${rule.discountValue}%`
                            : `-${formatIDR(rule.discountValue)}`}
                        </span>
                        <span className={`admin-staff-status ${rule.enabled ? 'on' : 'off'}`}>
                          {rule.enabled ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </div>
                      <div className="discount-rule-targets">
                        {targetDisplayName(rule).map((lbl, idx) => (
                          <span key={idx} className="badge badge-sm badge-blue">{lbl}</span>
                        ))}
                      </div>
                      <div className="admin-staff-email" style={{ marginTop: 4 }}>
                        Dibuat oleh {rule.updatedBy || 'Tim'} • {formatDateTime(rule.createdAt)}
                      </div>
                    </div>
                    <div className="admin-staff-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleToggleItemSale(rule.id)}
                      >
                        {rule.enabled ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm danger-text"
                        onClick={() => handleDeleteItemSale(rule.id)}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  // ══════════════════════════════════════════════════════════════════
  // RENDER: GENERATE COUPON PAGE + DIRECT GRANT TO LOGGED/DB USERS
  // ══════════════════════════════════════════════════════════════════
  return (
    <div className="admin-clean-split">
      {/* LEFT: Coupon Generator Form */}
      <div className="admin-cms-card">
        <div className="admin-cms-card-head">
          <div>
            <h3><Icon name="zap" size="sm" /> Generate Kupon Diskon</h3>
            <p>Buat kupon publik lewat kode atau kirim langsung ke akun pelanggan yang ada di database.</p>
          </div>
        </div>

        <form onSubmit={handleCreateCoupon} className="admin-cms-form">
          {/* Distribution Mode Switcher */}
          <div className="admin-cms-field">
            <label>Metode Distribusi Kupon</label>
            <div className="coupon-type-switch">
              <button
                type="button"
                className={grantMode === 'public' ? 'active' : ''}
                onClick={() => setGrantMode('public')}
              >
                Umum (Klaim via Kode)
              </button>
              <button
                type="button"
                className={grantMode === 'direct_users' ? 'active' : ''}
                onClick={() => setGrantMode('direct_users')}
              >
                Berikan Langsung ke Akun ({selectedUserKeys.length})
              </button>
            </div>
          </div>

          {/* Direct User Account Selector */}
          {grantMode === 'direct_users' && (
            <div className="coupon-user-picker-box">
              <div className="coupon-user-picker-head">
                <div>
                  <strong>Pilih Akun Pelanggan di Database ({selectedUserObjects.length} dipilih)</strong>
                  <span>
                    {hasAuthRpc
                      ? `Menampilkan ${dbUsers.length} akun terdaftar dari auth.users.`
                      : `Menampilkan ${dbUsers.length} akun dari pesanan & CS (jalankan discounts_and_coupons_setup.sql untuk memuat seluruh auth.users).`}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={loadDbUsers}
                    disabled={loadingDbUsers}
                    title="Muat ulang daftar akun"
                  >
                    <Icon name="refreshCw" size="sm" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setSelectedUserKeys(dbUsers.map(userKeyOf))}
                    disabled={dbUsers.length === 0}
                  >
                    Pilih Semua
                  </button>
                  {selectedUserKeys.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setSelectedUserKeys([])}
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>

              <div className="coupon-user-picker-tools">
                <input
                  type="text"
                  className="form-input"
                  placeholder="Cari nama atau email akun..."
                  value={userSearch}
                  onChange={e => setUserSearch(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="email"
                    className="form-input"
                    placeholder="Tambah email manual..."
                    value={manualGrantEmail}
                    onChange={e => setManualGrantEmail(e.target.value)}
                  />
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleAddManualEmail}>
                    + Tambah
                  </button>
                </div>
              </div>

              <div className="coupon-user-list">
                {loadingDbUsers ? (
                  <div className="coupon-user-empty">Memuat akun pelanggan dari database...</div>
                ) : filteredDbUsers.length === 0 ? (
                  <div className="coupon-user-empty">
                    Belum ada akun yang cocok. Tambah manual dengan email atau jalankan SQL migration terbaru.
                  </div>
                ) : (
                  filteredDbUsers.map(u => {
                    const k = userKeyOf(u)
                    const checked = selectedUserKeys.includes(k)
                    return (
                      <label key={k} className={`coupon-user-row ${checked ? 'checked' : ''}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectDbUser(u)}
                        />
                        <div className="coupon-user-avatar">{(u.fullName || u.email || 'U').charAt(0).toUpperCase()}</div>
                        <div className="coupon-user-meta">
                          <strong>{u.fullName || u.email}</strong>
                          <span>{u.email}</span>
                        </div>
                        <span className="coupon-user-src">
                          {u.source === 'auth' ? 'Akun DB' : u.source === 'order' ? 'Order' : u.source === 'cs' ? 'CS' : 'Manual'}
                        </span>
                      </label>
                    )
                  })
                )}
              </div>

              <div className="admin-cms-row-2" style={{ marginTop: 8 }}>
                <label className={`admin-perm-compact-card ${exclusiveToSelected ? 'checked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={exclusiveToSelected}
                    onChange={e => setExclusiveToSelected(e.target.checked)}
                  />
                  <div>
                    <strong>Eksklusif Akun Terpilih</strong>
                    <span>Orang lain tidak bisa klaim kode ini.</span>
                  </div>
                </label>

                <label className={`admin-perm-compact-card ${notifyAssignedUsers ? 'checked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={notifyAssignedUsers}
                    onChange={e => setNotifyAssignedUsers(e.target.checked)}
                  />
                  <div>
                    <strong>Kirim Notifikasi ke Akun</strong>
                    <span>Kupon langsung muncul di lonceng &amp; Checkout.</span>
                  </div>
                </label>
              </div>
            </div>
          )}

          <div className="admin-cms-field">
            <label>Kode Kupon {batchUnique ? '(Awalan Prefix Kode Unik)' : '*'}</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                placeholder="BLACKFRIDAY100K"
                value={couponCodeInput}
                onChange={e => setCouponCodeInput(normalizeCouponCode(e.target.value))}
                maxLength={28}
                required
                style={{ fontFamily: 'ui-monospace, monospace', fontWeight: 700, letterSpacing: '0.04em' }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCouponCodeInput(generateRandomCouponCode('CB'))}
                style={{ flexShrink: 0 }}
              >
                <Icon name="refreshCw" size="sm" /> Acak Kode
              </button>
            </div>
          </div>

          {/* Discount Type & Value (% or IDR fixed amount) */}
          <div className="admin-cms-field">
            <label>Nilai Diskon Kupon</label>
            <div className="coupon-type-switch">
              <button
                type="button"
                className={couponDiscountType === 'percent' ? 'active' : ''}
                onClick={() => {
                  setCouponDiscountType('percent')
                  if (Number(couponDiscountValue) > 100) setCouponDiscountValue(20)
                }}
              >
                Persentase (%)
              </button>
              <button
                type="button"
                className={couponDiscountType === 'fixed' ? 'active' : ''}
                onClick={() => {
                  setCouponDiscountType('fixed')
                  if (Number(couponDiscountValue) <= 100) setCouponDiscountValue(100000)
                }}
              >
                Potongan Tetap (Rp / IDR)
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <input
                type="number"
                min={1}
                max={couponDiscountType === 'percent' ? 100 : undefined}
                step={couponDiscountType === 'percent' ? 1 : 5000}
                value={couponDiscountValue}
                onChange={e => setCouponDiscountValue(e.target.value)}
                required
              />
              <span className="coupon-unit-tag">
                {couponDiscountType === 'percent' ? '% OFF' : 'IDR OFF'}
              </span>
            </div>

            <div className="discount-preset-row" style={{ marginTop: 8, marginBottom: 0 }}>
              {couponDiscountType === 'percent' ? (
                [10, 15, 25, 50].map(pct => (
                  <button
                    key={pct}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setCouponDiscountValue(pct)}
                  >
                    {pct}%
                  </button>
                ))
              ) : (
                [25000, 50000, 100000, 200000].map(amt => (
                  <button
                    key={amt}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setCouponDiscountValue(amt)}
                  >
                    {formatIDR(amt)}
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="admin-cms-row-2">
            <div className="admin-cms-field">
              <label>Max Uses on Items (Default: 1)</label>
              <input
                type="number"
                min={1}
                max={1000}
                value={maxItemsCovered}
                onChange={e => setMaxItemsCovered(e.target.value)}
                required
              />
              <small className="discount-field-hint">
                Default 1: hanya men-diskon 1 item per pesanan. Jika diset 2, tetap terpakai 1x walau beli 1 item.
              </small>
            </div>

            <div className="admin-cms-field">
              <label>Redeemable (Max Orang)</label>
              <input
                type="number"
                min={0}
                placeholder={grantMode === 'direct_users' && exclusiveToSelected ? `Otomatis ${selectedUserObjects.length || 0} org` : 'Kosong = Bebas (∞ orang)'}
                value={grantMode === 'direct_users' && exclusiveToSelected ? (selectedUserObjects.length || '') : maxRedeemers}
                disabled={grantMode === 'direct_users' && exclusiveToSelected}
                onChange={e => setMaxRedeemers(e.target.value)}
              />
              <small className="discount-field-hint">
                Berapa orang berbeda yang bisa mengklaim kode ini. Kosongkan untuk tanpa batas orang.
              </small>
            </div>
          </div>

          <div className="admin-cms-row-2">
            <div className="admin-cms-field">
              <label>Qty Kupon (Total Pemakaian)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="number"
                  min={1}
                  value={couponQty}
                  onChange={e => setCouponQty(e.target.value)}
                  required
                />
                {grantMode === 'direct_users' && selectedUserObjects.length > 0 && Number(couponQty) !== selectedUserObjects.length && !batchUnique && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setCouponQty(selectedUserObjects.length)}
                    title="Samakan Qty dengan jumlah akun dipilih"
                  >
                    = {selectedUserObjects.length}
                  </button>
                )}
              </div>
              <small className="discount-field-hint">
                {grantMode === 'direct_users' && batchUnique
                  ? 'Pemakaian per kode unik untuk masing-masing user terpilih.'
                  : 'Total kuota berapa kali kupon bisa digunakan di checkout.'}
              </small>
            </div>

            <div className="admin-cms-field">
              <label>Minimum Purchase (Rp)</label>
              <input
                type="number"
                min={0}
                step={5000}
                placeholder="Kosong / 0 = Bebas (Any)"
                value={minPurchase}
                onChange={e => setMinPurchase(e.target.value)}
              />
              <small className="discount-field-hint">
                Minimal subtotal belanja. Kosongkan jika berlaku tanpa minimal belanja.
              </small>
            </div>
          </div>

          <div className="admin-cms-row-2">
            <div className="admin-cms-field">
              <label>Keterangan Singkat (Opsional)</label>
              <input
                type="text"
                placeholder="Contoh: Voucher Promo Spesial Pelanggan"
                value={couponDesc}
                onChange={e => setCouponDesc(e.target.value)}
                maxLength={100}
              />
            </div>

            <div className="admin-cms-field">
              <label>Tanggal Kedaluwarsa (Opsional)</label>
              <input
                type="date"
                value={expiresDate}
                onChange={e => setExpiresDate(e.target.value)}
              />
            </div>
          </div>

          <label className={`admin-perm-compact-card ${batchUnique ? 'checked' : ''}`}>
            <input
              type="checkbox"
              checked={batchUnique}
              onChange={e => setBatchUnique(e.target.checked)}
            />
            <div>
              <strong>
                {grantMode === 'direct_users'
                  ? `Generate kode unik berbeda untuk tiap akun (${selectedUserObjects.length} kode)`
                  : `Generate ${Math.min(100, Math.max(1, Number(couponQty) || 1))} kode unik terpisah`}
              </strong>
              <span>
                Membuat kode acak unik individual (contoh: {couponCodeInput || 'CB'}-X9K2M1).
              </span>
            </div>
          </label>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
            <Icon name="zap" size="sm" />
            {grantMode === 'direct_users'
              ? `Generate & Berikan ke ${selectedUserObjects.length} Akun Pelanggan`
              : batchUnique && Number(couponQty) > 1
                ? `Generate ${Math.min(100, Number(couponQty))} Kode Kupon Unik`
                : 'Buat & Aktifkan Kupon'}
          </button>
        </form>
      </div>

      {/* RIGHT: Generated Coupons Directory */}
      <div className="admin-cms-card">
        <div className="admin-cms-card-head">
          <div>
            <h3><Icon name="tag" size="sm" /> Daftar Kupon Dihasilkan ({coupons.length})</h3>
            <p>Pantau kuota, penerima akun langsung, dan kelola status kupon.</p>
          </div>
          <input
            type="text"
            className="form-input"
            placeholder="Cari kode / penerima..."
            value={couponSearch}
            onChange={e => setCouponSearch(e.target.value)}
            style={{ width: 190, height: 34, fontSize: 12 }}
          />
        </div>

        {filteredCoupons.length === 0 ? (
          <div className="admin-cms-empty">
            Belum ada kupon diskon. Gunakan form di sebelah kiri untuk generate kupon pertama!
          </div>
        ) : (
          <div className="admin-staff-list">
            {filteredCoupons.map(c => {
              const remaining = getCouponRemainingQty(c)
              const maxRed = Math.max(0, Number(c.maxRedeemers) || 0)
              const redeemersList = Array.isArray(c.redeemedUsers) ? c.redeemedUsers : []
              const isExpired = c.expiresAt && new Date(c.expiresAt).getTime() < Date.now()
              const isExhausted = remaining <= 0
              const isGrantExpanded = sendingExistingId === c.id

              return (
                <div key={c.id} className={`admin-staff-item ${c.enabled === false || isExhausted || isExpired ? 'suspended' : ''}`}>
                  <div className="admin-staff-top">
                    <div>
                      <div className="admin-staff-name">
                        <code className="coupon-code-pill">{c.code}</code>
                        <span className="badge badge-sm badge-green">
                          {c.discountType === 'percent' ? `${c.discountValue}% OFF` : `${formatIDR(c.discountValue)} OFF`}
                        </span>
                        {c.assignedOnly && (
                          <span className="badge badge-sm badge-purple">Khusus Akun</span>
                        )}
                        {c.enabled === false ? (
                          <span className="admin-staff-status off">Nonaktif</span>
                        ) : isExpired ? (
                          <span className="admin-staff-status off">Kedaluwarsa</span>
                        ) : isExhausted ? (
                          <span className="admin-staff-status off">Habis</span>
                        ) : (
                          <span className="admin-staff-status on">Aktif</span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                        {c.description}
                      </div>
                      {redeemersList.length > 0 && (
                        <div className="coupon-recipients-strip">
                          <span>Penerima:</span>
                          {redeemersList.slice(0, 3).map((r, i) => (
                            <span key={i} className="badge badge-sm badge-blue">
                              {r.fullName || r.email}
                            </span>
                          ))}
                          {redeemersList.length > 3 && (
                            <span className="badge badge-sm badge-purple">+{redeemersList.length - 3} lainnya</span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="admin-staff-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleCopyCode(c.code)}
                        title="Salin kode"
                      >
                        <Icon name="copy" size="sm" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setGrantMode('direct_users')
                          if (selectedUserObjects.length > 0) handleGrantExistingCoupon(c)
                          else setSendingExistingId(isGrantExpanded ? null : c.id)
                        }}
                        title="Kirim kupon ini langsung ke akun user terpilih"
                      >
                        <Icon name="send" size="sm" /> Beri User
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleRestockCoupon(c.id, 5)}
                        title="Tambah +5 kuota qty"
                      >
                        +5 Qty
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleToggleCoupon(c.id)}
                      >
                        {c.enabled === false ? 'Aktifkan' : 'Nonaktifkan'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm danger-text"
                        onClick={() => handleDeleteCoupon(c.id, c.code)}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>

                  {isGrantExpanded && (
                    <div className="coupon-inline-grant-hint">
                      <span>Pilih akun pelanggan di panel kiri (&ldquo;Berikan Langsung ke Akun&rdquo;), lalu klik tombol <strong>Kirim ke {selectedUserObjects.length || '...'} Akun</strong>:</span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={selectedUserObjects.length === 0}
                        onClick={() => handleGrantExistingCoupon(c)}
                      >
                        Kirim ke {selectedUserObjects.length} Akun
                      </button>
                    </div>
                  )}

                  <div className="coupon-metrics-grid">
                    <div>
                      <span>MAX ITEM / ORDER</span>
                      <strong>{c.maxItemsCovered || 1} item</strong>
                    </div>
                    <div>
                      <span>REDEEMABLE</span>
                      <strong>{redeemersList.length} / {maxRed > 0 ? `${maxRed} org` : '∞ orang'}</strong>
                    </div>
                    <div>
                      <span>QTY KUPON</span>
                      <strong>{remaining} sisa ({c.usedCount || 0}/{c.qty})</strong>
                    </div>
                    <div>
                      <span>MIN. BELANJA</span>
                      <strong>{Number(c.minPurchase) > 0 ? formatIDR(c.minPurchase) : 'Bebas (Any)'}</strong>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
