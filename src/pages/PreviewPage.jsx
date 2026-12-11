import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icons'
import { useOrder, SIZES, MATERIALS, formatIDR } from '../context/OrderContext'
import { useAuth } from '../context/AuthContext'
import {
  isRenderableImage,
  fitScale,
  presetTransform,
  imageBox,
  croppedImageBox,
  normalizeCrop,
  visualCropForRotation,
  sourceCropFromVisual,
  analyzePlacement,
  imageStyle,
  getLocalDesignHistory,
  recordLocalDesign,
  removeLocalDesign,
} from '../lib/design'
import { listMyDesigns, downloadDesign } from '../lib/orders'

export default function PreviewPage() {
  const { user } = useAuth()
  const { order, updateOrder, getPrice, sizes: SIZES, materials: MATERIALS } = useOrder()
  const price = getPrice()

  // Automatically use the size the user picked before, or default to 90×180 (index 1) if they came from navbar
  const hasPickedSizeBefore = order.selectedSize !== null
  const activeSizeIdx = hasPickedSizeBefore ? order.selectedSize : 1
  const size = SIZES[activeSizeIdx] || SIZES[1] || SIZES[0]

  // Dimensions — for custom sizes, use user-defined dimensions
  const bannerW = size.isCustom ? (Number(order.customWidth) || 100) : size.w
  const bannerH = size.isCustom ? (Number(order.customHeight) || 200) : size.h
  const isLandscape = bannerW >= bannerH

  // simplify ratio display
  const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b))
  const divisor = gcd(Math.round(bannerW), Math.round(bannerH)) || 1
  const ratio = `${Math.round(bannerW / divisor)}:${Math.round(bannerH / divisor)}`

  const [zoom, setZoom] = useState(100)
  const [adjustMode, setAdjustMode] = useState(false)
  const [overlays, setOverlays] = useState({
    bleed: true,
    cutLine: true,
    safeZone: true,
    grommets: true,
    ghostOverflow: true,
  })
  const toggleOverlay = (key) => setOverlays(p => ({ ...p, [key]: !p[key] }))
  const [dragOver, setDragOver] = useState(false)
  const [imgNaturalSize, setImgNaturalSize] = useState({ w: 0, h: 0 })
  const [stagePx, setStagePx] = useState({ w: 0, h: 0 })
  const [dragState, setDragState] = useState(null) // { type: 'move' | 'resize' | 'crop', ... }

  // Design History state (combines local uploads + past Supabase orders)
  const [localDesigns, setLocalDesigns] = useState(() => getLocalDesignHistory())
  const [remoteDesigns, setRemoteDesigns] = useState([])
  const [remoteOrderCount, setRemoteOrderCount] = useState(0)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [loadingDesignId, setLoadingDesignId] = useState(null)
  const [historyError, setHistoryError] = useState('')

  const fileInputRef = useRef(null)
  const stageRef = useRef(null)
  const historyRef = useRef(null)
  const didDragMoveRef = useRef(false)

  const imageUrl = order.uploadedFileUrl
  const fileMime = order.uploadedFile?.type || 'image/jpeg'
  const canRenderImg = Boolean(imageUrl) && (isRenderableImage(fileMime) || imageUrl.startsWith('data:image/'))

  // Measure the banner stage pixel dimensions so we can compute exact image placement
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const updateSize = () => {
      const rect = el.getBoundingClientRect()
      const z = zoom / 100
      setStagePx({
        w: rect.width / (z || 1),
        h: rect.height / (z || 1),
      })
    }
    updateSize()
    const ro = new ResizeObserver(updateSize)
    ro.observe(el)
    return () => ro.disconnect()
  }, [bannerW, bannerH, zoom])

  // Load remote design history from Supabase if user is logged in
  useEffect(() => {
    if (!user?.id) {
      setRemoteDesigns([])
      setRemoteOrderCount(0)
      return
    }
    let cancelled = false
    setLoadingHistory(true)
    listMyDesigns(user.id)
      .then(({ items, orderCount }) => {
        if (cancelled) return
        setRemoteDesigns(items || [])
        setRemoteOrderCount(orderCount || 0)
      })
      .catch(err => {
        if (!cancelled) setHistoryError(err.message || '')
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false)
      })
    return () => { cancelled = true }
  }, [user?.id])

  // Ensure any file uploaded on /order is also recorded in local design history
  useEffect(() => {
    if (order.uploadedFile && order.uploadedFileUrl) {
      recordLocalDesign({
        file: order.uploadedFile,
        dataUrl: order.uploadedFileUrl,
        bannerW,
        bannerH,
      }).then(setLocalDesigns)
    }
  }, [order.uploadedFile?.name, order.uploadedFileUrl]) // eslint-disable-line react-hooks/exhaustive-deps

  // Compute active transform (defaults to 'cover' when no transform saved yet)
  const activeTransform = useMemo(() => {
    const nw = imgNaturalSize.w || 1000
    const nh = imgNaturalSize.h || 1000
    const saved = order.designTransform
    if (!saved) {
      return presetTransform('cover', nw, nh, bannerW, bannerH, 0)
    }
    if (saved.mode === 'cover' || saved.mode === 'contain') {
      return presetTransform(saved.mode, nw, nh, bannerW, bannerH, saved.rotation || 0, saved.crop)
    }
    return {
      mode: 'manual',
      rotation: saved.rotation || 0,
      x: Number(saved.x) || 0,
      y: Number(saved.y) || 0,
      scale: Math.max(0.1, Number(saved.scale) || 1),
      crop: normalizeCrop(saved.crop),
    }
  }, [order.designTransform, imgNaturalSize.w, imgNaturalSize.h, bannerW, bannerH])

  const hasCrop = useMemo(() => {
    const c = activeTransform.crop
    if (!c) return false
    return c.left > 0.005 || c.top > 0.005 || c.right > 0.005 || c.bottom > 0.005
  }, [activeTransform.crop])

  // Reference cover scale so the slider can show 100% = Fit Cover
  const baseCoverScale = useMemo(() => {
    const nw = imgNaturalSize.w || 1000
    const nh = imgNaturalSize.h || 1000
    return fitScale('cover', nw, nh, bannerW, bannerH, activeTransform.rotation || 0)
  }, [imgNaturalSize.w, imgNaturalSize.h, bannerW, bannerH, activeTransform.rotation])

  const scalePercent = Math.round((activeTransform.scale / (baseCoverScale || 1)) * 100)

  const setTransform = useCallback((nextTransform) => {
    updateOrder({ designTransform: nextTransform })
  }, [updateOrder])

  const handleScalePercentChange = (pct) => {
    const clamped = Math.max(20, Math.min(300, Number(pct) || 100))
    const newScale = (clamped / 100) * (baseCoverScale || 1)
    setTransform({
      ...activeTransform,
      mode: 'manual',
      scale: newScale,
    })
  }

  const handleFile = useCallback((file) => {
    if (!file) return
    const fileMeta = { name: file.name, size: file.size, type: file.type || 'image/jpeg' }
    const reader = new FileReader()
    reader.onload = (e) => {
      const dataUrl = e.target.result
      updateOrder({
        uploadedFile: fileMeta,
        uploadedFileUrl: dataUrl,
        designTransform: null,
      })
      recordLocalDesign({ file: fileMeta, dataUrl, bannerW, bannerH }).then(setLocalDesigns)
    }
    reader.readAsDataURL(file)
  }, [updateOrder, bannerW, bannerH])

  const handleDrop = (e) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files?.[0]) handleFile(e.dataTransfer.files[0])
  }

  const handleImageLoad = (e) => {
    const nw = e.target.naturalWidth
    const nh = e.target.naturalHeight
    setImgNaturalSize({ w: nw, h: nh })
    if (!order.designTransform) {
      updateOrder({
        designTransform: presetTransform('cover', nw, nh, bannerW, bannerH, 0),
      })
    }
  }

  // Size selection handler on PreviewPage
  const handleSelectSize = (idx) => {
    updateOrder({ selectedSize: idx })
  }

  // Quick alignment & fit actions
  const handleFitCover = () => {
    const nw = imgNaturalSize.w || 1000
    const nh = imgNaturalSize.h || 1000
    setTransform(presetTransform('cover', nw, nh, bannerW, bannerH, activeTransform.rotation || 0, activeTransform.crop))
  }

  const handleFitContain = () => {
    const nw = imgNaturalSize.w || 1000
    const nh = imgNaturalSize.h || 1000
    setTransform(presetTransform('contain', nw, nh, bannerW, bannerH, activeTransform.rotation || 0, activeTransform.crop))
  }

  const handleCenter = () => {
    setTransform({
      ...activeTransform,
      x: 0,
      y: 0,
    })
  }

  const handleRotate90 = () => {
    const nextRot = ((activeTransform.rotation || 0) + 90) % 360
    const nw = imgNaturalSize.w || 1000
    const nh = imgNaturalSize.h || 1000
    if (activeTransform.mode === 'cover' || activeTransform.mode === 'contain') {
      setTransform(presetTransform(activeTransform.mode, nw, nh, bannerW, bannerH, nextRot, activeTransform.crop))
    } else {
      setTransform({
        ...activeTransform,
        rotation: nextRot,
      })
    }
  }

  const handleResetCrop = () => {
    setTransform({
      ...activeTransform,
      crop: { left: 0, top: 0, right: 0, bottom: 0 },
    })
  }

  const handleReset = () => {
    const nw = imgNaturalSize.w || 1000
    const nh = imgNaturalSize.h || 1000
    setTransform(presetTransform('cover', nw, nh, bannerW, bannerH, 0))
    setZoom(100)
    setAdjustMode(false)
  }

  // Escape key dismisses active resize / crop handles
  useEffect(() => {
    if (!adjustMode) return
    const onKey = (e) => {
      if (e.key === 'Escape') setAdjustMode(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [adjustMode])

  // Interactive Pointer Drag (Move / Pan, Crop Edges/Corners, and Scale Resize)
  const startPointerDrag = (e, type = 'move', handle = null) => {
    if (!canRenderImg) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    didDragMoveRef.current = false
    const nw = imgNaturalSize.w || stagePx.w || 1000
    const nh = imgNaturalSize.h || stagePx.h || 1000
    const fullBox = imageBox(activeTransform, nw, nh, bannerW, bannerH)
    const vCrop = visualCropForRotation(activeTransform.crop, activeTransform.rotation || 0)
    setDragState({
      type,
      corner: handle,
      edge: handle,
      startX: e.clientX,
      startY: e.clientY,
      startTransform: { ...activeTransform, crop: normalizeCrop(activeTransform.crop) },
      startFullBox: fullBox,
      startVisualCrop: vCrop,
    })
  }

  useEffect(() => {
    if (!dragState) return
    const handlePointerMove = (e) => {
      const z = (zoom / 100) || 1
      const bw = (stagePx.w || 400) * z
      const bh = (stagePx.h || 400) * z
      const dx = e.clientX - dragState.startX
      const dy = e.clientY - dragState.startY

      if (Math.hypot(dx, dy) >= 4) {
        didDragMoveRef.current = true
      }

      if (dragState.type === 'move') {
        if (!didDragMoveRef.current) return
        setTransform({
          ...dragState.startTransform,
          mode: 'manual',
          x: Math.max(-1.2, Math.min(1.2, dragState.startTransform.x + dx / bw)),
          y: Math.max(-1.2, Math.min(1.2, dragState.startTransform.y + dy / bh)),
        })
      } else if (dragState.type === 'resize') {
        const sv = dragState.startVisualCrop || { left: 0, top: 0, right: 0, bottom: 0 }
        const visFracW = Math.max(0.1, 1 - (sv.left || 0) - (sv.right || 0))
        const visFracH = Math.max(0.1, 1 - (sv.top || 0) - (sv.bottom || 0))
        const visPxW = Math.max(40, (dragState.startFullBox?.bbW || 1) * bw * visFracW)
        const visPxH = Math.max(40, (dragState.startFullBox?.bbH || 1) * bh * visFracH)
        const signX = dragState.corner?.includes('w') ? -1 : 1
        const signY = dragState.corner?.includes('n') ? -1 : 1
        const deltaFrac = ((dx * signX) / (visPxW / 2) + (dy * signY) / (visPxH / 2)) / 2
        const nextScale = Math.max(
          (baseCoverScale || 1) * 0.15,
          Math.min((baseCoverScale || 1) * 3.5, dragState.startTransform.scale * (1 + deltaFrac))
        )
        setTransform({
          ...dragState.startTransform,
          mode: 'manual',
          scale: nextScale,
        })
      } else if (dragState.type === 'crop') {
        const edge = dragState.edge || ''
        const fullPxW = Math.max(20, (dragState.startFullBox?.bbW || 1) * bw)
        const fullPxH = Math.max(20, (dragState.startFullBox?.bbH || 1) * bh)
        const dW = dx / fullPxW
        const dH = dy / fullPxH
        const sv = dragState.startVisualCrop || { left: 0, top: 0, right: 0, bottom: 0 }
        let { left, top, right, bottom } = sv

        if (edge.includes('w')) {
          left = Math.max(0, Math.min(0.92 - right, sv.left + dW))
        }
        if (edge.includes('e')) {
          right = Math.max(0, Math.min(0.92 - left, sv.right - dW))
        }
        if (edge.includes('n')) {
          top = Math.max(0, Math.min(0.92 - bottom, sv.top + dH))
        }
        if (edge.includes('s')) {
          bottom = Math.max(0, Math.min(0.92 - top, sv.bottom - dH))
        }

        const nextSrcCrop = sourceCropFromVisual(
          { left, top, right, bottom },
          dragState.startTransform.rotation || 0
        )
        setTransform({
          ...dragState.startTransform,
          crop: nextSrcCrop,
        })
      }
    }

    const handlePointerUp = () => {
      // Plain click on the image without dragging toggles Resize & Manual Crop handles
      if (dragState?.type === 'move' && !didDragMoveRef.current) {
        setAdjustMode(v => !v)
      }
      didDragMoveRef.current = false
      setDragState(null)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }
  }, [dragState, stagePx.w, stagePx.h, zoom, baseCoverScale, setTransform])

  // Compute inline style for both the outer ghost image and inner opaque clipped image
  const computedImgStyle = useMemo(() => {
    if (!canRenderImg || !stagePx.w || !stagePx.h) return { display: 'none' }
    const nw = imgNaturalSize.w || stagePx.w
    const nh = imgNaturalSize.h || stagePx.h
    const raw = imageStyle(activeTransform, nw, nh, stagePx.w, stagePx.h)
    return {
      position: 'absolute',
      width: `${raw.width}px`,
      height: `${raw.height}px`,
      left: `${raw.left}px`,
      top: `${raw.top}px`,
      transform: raw.transform,
      clipPath: raw.clipPath,
      maxWidth: 'none',
      maxHeight: 'none',
      transition: dragState ? 'none' : 'left 0.12s ease, top 0.12s ease, width 0.12s ease, height 0.12s ease, transform 0.18s ease',
    }
  }, [canRenderImg, stagePx.w, stagePx.h, imgNaturalSize.w, imgNaturalSize.h, activeTransform, dragState])

  // Uncropped reference frame & active cropped bounding box in stage pixels
  const boundsDataPx = useMemo(() => {
    if (!canRenderImg || !stagePx.w || !stagePx.h) return null
    const nw = imgNaturalSize.w || stagePx.w
    const nh = imgNaturalSize.h || stagePx.h
    const cropped = croppedImageBox(activeTransform, nw, nh, bannerW, bannerH)
    return {
      cropped: {
        left: cropped.left * stagePx.w,
        top: cropped.top * stagePx.h,
        width: cropped.bbW * stagePx.w,
        height: cropped.bbH * stagePx.h,
      },
      full: {
        left: cropped.fullBox.left * stagePx.w,
        top: cropped.fullBox.top * stagePx.h,
        width: cropped.fullBox.bbW * stagePx.w,
        height: cropped.fullBox.bbH * stagePx.h,
      },
    }
  }, [canRenderImg, stagePx.w, stagePx.h, imgNaturalSize.w, imgNaturalSize.h, activeTransform, bannerW, bannerH])

  // Real preflight metrics from analyzePlacement
  const metrics = useMemo(() => {
    if (!canRenderImg || !imgNaturalSize.w || !imgNaturalSize.h) {
      return { dpi: 0, coverage: 0, visible: 0 }
    }
    return analyzePlacement(activeTransform, imgNaturalSize.w, imgNaturalSize.h, bannerW, bannerH)
  }, [canRenderImg, activeTransform, imgNaturalSize.w, imgNaturalSize.h, bannerW, bannerH])

  const effectiveDpi = Math.round(metrics.dpi || 0)
  const coveragePct = Math.round((metrics.coverage || 0) * 100)
  const visiblePct = Math.round((metrics.visible || 0) * 100)
  const croppedOutPct = Math.max(0, 100 - visiblePct)

  // Preflight score calculation
  const preflightScore = useMemo(() => {
    if (!imageUrl) return null
    if (!canRenderImg) return 95
    let score = 100
    if (coveragePct < 99) score -= Math.min(35, (100 - coveragePct))
    if (effectiveDpi > 0 && effectiveDpi < 72) score -= 18
    else if (effectiveDpi > 0 && effectiveDpi < 100) score -= 6
    return Math.max(40, Math.round(score))
  }, [imageUrl, canRenderImg, coveragePct, effectiveDpi])

  // Combine local session designs + remote Supabase designs into a unified history list
  const combinedHistory = useMemo(() => {
    const items = []
    const seenNames = new Set()

    for (const local of localDesigns) {
      seenNames.add(local.name)
      items.push({
        key: local.id,
        source: 'local',
        name: local.name,
        thumbUrl: local.thumbUrl || local.fullDataUrl,
        fullDataUrl: local.fullDataUrl,
        type: local.type,
        size: local.size,
        dims: local.width && local.height ? `${local.width} × ${local.height} px` : `${local.bannerW} × ${local.bannerH} cm`,
        bannerDims: `${local.bannerW || bannerW} × ${local.bannerH || bannerH} cm`,
        date: local.lastUsedAt || local.createdAt,
        badge: order.uploadedFile?.name === local.name && imageUrl ? 'Aktif Sekarang' : 'Tersimpan di Sesi',
        isActive: order.uploadedFile?.name === local.name && Boolean(imageUrl),
        raw: local,
      })
    }

    for (const rem of remoteDesigns) {
      if (seenNames.has(rem.design_name)) continue
      items.push({
        key: rem.design_path,
        source: 'remote',
        name: rem.design_name || 'Desain Banner',
        thumbUrl: rem.url,
        type: rem.design_mime || 'image/jpeg',
        size: rem.design_size || 0,
        dims: `${rem.width_cm} × ${rem.height_cm} cm`,
        bannerDims: `${rem.width_cm} × ${rem.height_cm} cm`,
        date: rem.created_at,
        orderCode: rem.order_code,
        badge: `Order #${rem.order_code}`,
        isActive: false,
        raw: rem,
      })
    }

    return items
  }, [localDesigns, remoteDesigns, order.uploadedFile?.name, imageUrl, bannerW, bannerH])

  const handleUseHistoryDesign = async (item) => {
    setHistoryError('')
    if (item.source === 'local') {
      const dataUrl = item.fullDataUrl || item.thumbUrl
      if (!dataUrl) {
        setHistoryError('File sesi ini perlu di-upload ulang.')
        return
      }
      updateOrder({
        uploadedFile: { name: item.name, size: item.size || 0, type: item.type || 'image/jpeg' },
        uploadedFileUrl: dataUrl,
        designTransform: null,
      })
      return
    }

    // Remote design from Supabase storage
    try {
      setLoadingDesignId(item.key)
      const { blob, dataUrl } = await downloadDesign(item.raw.design_path)
      const fileMeta = {
        name: item.name,
        size: blob.size || item.size || 0,
        type: blob.type || item.type || 'image/jpeg',
      }
      updateOrder({
        uploadedFile: fileMeta,
        uploadedFileUrl: dataUrl,
        designTransform: null,
      })
      recordLocalDesign({ file: fileMeta, dataUrl, bannerW, bannerH }).then(setLocalDesigns)
    } catch (err) {
      setHistoryError(err.message || 'Gagal memuat desain dari riwayat.')
    } finally {
      setLoadingDesignId(null)
    }
  }

  const handleDeleteHistoryItem = (item, e) => {
    e.stopPropagation()
    if (item.source === 'local') {
      const next = removeLocalDesign(item.raw.id)
      setLocalDesigns(next)
    }
  }

  // Generate ruler ticks dynamically based on banner dimensions
  const generateRulerTicks = (totalCm, count = 7) => {
    const ticks = []
    for (let i = 0; i < count; i++) {
      const val = Math.round((totalCm / (count - 1)) * i)
      if (i === 0) ticks.push('0 cm')
      else if (i === Math.floor(count / 2)) ticks.push(`${val} (Tengah)`)
      else if (i === count - 1) ticks.push(`${totalCm} cm`)
      else ticks.push(`${val}`)
    }
    return ticks
  }

  const hRulerTicks = generateRulerTicks(bannerW)

  // Generate grommet positions for visual overlay
  const getGrommetPositions = () => {
    if (!overlays.grommets) return []
    const spacing = 60 // cm
    const positions = [
      { left: '0%', top: '0%' },
      { left: '100%', top: '0%' },
      { left: '0%', top: '100%' },
      { left: '100%', top: '100%' },
    ]
    const hCount = Math.floor(bannerW / spacing)
    for (let i = 1; i < hCount; i++) {
      const pct = ((i * spacing) / bannerW) * 100
      positions.push({ left: `${pct}%`, top: '0%' })
      positions.push({ left: `${pct}%`, top: '100%' })
    }
    const vCount = Math.floor(bannerH / spacing)
    for (let i = 1; i < vCount; i++) {
      const pct = ((i * spacing) / bannerH) * 100
      positions.push({ left: '0%', top: `${pct}%` })
      positions.push({ left: '100%', top: `${pct}%` })
    }
    return positions
  }

  return (
    <div className="page active">
      <div className="container-wide">
        <div className="preview-layout">

          {/* LEFT PANEL: Size Selector, Scale, Fit Mode, Material */}
          <div className="preview-panel">
            <div className="preview-panel-header">
              <div className="preview-panel-title">
                <Icon name="printer" size="sm" />
                Print & Canvas Matrix
              </div>
              <span className="badge badge-blue badge-sm">Preflight</span>
            </div>

            {/* Banner Size Selector — Auto-selects previous choice OR lets navbar visitors pick right here */}
            <div className="canvas-section">
              <div className="canvas-section-title" style={{ justifyContent: 'space-between' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Icon name="check" size="sm" /> Ukuran Banner
                </span>
                <span className={`badge badge-sm ${hasPickedSizeBefore ? 'badge-green' : 'badge-yellow'}`}>
                  {hasPickedSizeBefore ? 'Terpilih' : 'Pilih Ukuran'}
                </span>
              </div>

              {!hasPickedSizeBefore && (
                <div className="preview-size-notice">
                  Anda masuk langsung dari menu navigasi. Pilih ukuran banner di bawah atau gunakan ukuran standar <strong>90 × 180 cm</strong>:
                </div>
              )}

              <div className="preview-size-grid">
                {SIZES.map((s, idx) => {
                  const active = activeSizeIdx === idx
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`preview-size-pill ${active ? 'active' : ''}`}
                      onClick={() => handleSelectSize(idx)}
                    >
                      <span className="pill-dim">{s.isCustom ? 'Custom cm' : s.name.replace(' cm', '')}</span>
                      <span className="pill-sub">{s.isCustom ? `${order.customWidth || 100}×${order.customHeight || 200}` : formatIDR(s.price)}</span>
                    </button>
                  )
                })}
              </div>

              <div className="canvas-value" style={{ marginTop: 10 }}>
                {size.isCustom ? `${bannerW} × ${bannerH} cm (Custom)` : `${bannerW} cm × ${bannerH} cm (${ratio})`}
              </div>
              <div className="canvas-sub">
                Orientasi: Banner {isLandscape ? 'Horizontal (Landscape)' : 'Vertikal (Portrait)'}
              </div>
            </div>

            {/* Custom size input — shown whenever Ukuran Custom is active */}
            {size.isCustom && (
              <div className="canvas-section">
                <div className="canvas-section-title"><Icon name="edit" size="sm" /> Dimensi Custom (cm)</div>
                <div className="custom-size-inputs">
                  <div className="custom-size-field">
                    <label>Lebar (cm)</label>
                    <input
                      type="number"
                      min="20"
                      max="600"
                      value={order.customWidth || 100}
                      onChange={e => updateOrder({
                        selectedSize: activeSizeIdx,
                        customWidth: Math.max(20, Math.min(600, parseInt(e.target.value, 10) || 20)),
                      })}
                    />
                  </div>
                  <span className="custom-size-x">×</span>
                  <div className="custom-size-field">
                    <label>Tinggi (cm)</label>
                    <input
                      type="number"
                      min="20"
                      max="600"
                      value={order.customHeight || 200}
                      onChange={e => updateOrder({
                        selectedSize: activeSizeIdx,
                        customHeight: Math.max(20, Math.min(600, parseInt(e.target.value, 10) || 20)),
                      })}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Artwork Scale */}
            <div className="canvas-section">
              <div className="canvas-section-title">
                <Icon name="zoomIn" size="sm" />
                Skala Gambar
                <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--accent-light)', fontWeight: 700 }}>
                  {scalePercent}%
                </span>
              </div>
              <div className="slider-container">
                <input
                  type="range"
                  min="25"
                  max="250"
                  value={Math.max(25, Math.min(250, scalePercent))}
                  disabled={!canRenderImg}
                  onChange={e => handleScalePercentChange(+e.target.value)}
                />
              </div>
              <div className="slider-labels">
                <span>25% (Kecil)</span>
                <span
                  style={{ cursor: canRenderImg ? 'pointer' : 'default', color: 'var(--accent-light)' }}
                  onClick={() => canRenderImg && handleScalePercentChange(100)}
                >
                  100% (Pas Banner)
                </span>
                <span>250% (Zoom)</span>
              </div>
            </div>

            {/* Canvas Fit Mode */}
            <div className="canvas-section">
              <div className="canvas-section-title"><Icon name="maximize" size="sm" /> Mode Penempatan</div>
              <div className="canvas-tabs">
                <button
                  type="button"
                  className={`canvas-tab ${activeTransform.mode === 'cover' && !adjustMode ? 'active' : ''}`}
                  onClick={() => { setAdjustMode(false); handleFitCover() }}
                  disabled={!canRenderImg}
                >
                  Bleed (Penuh)
                </button>
                <button
                  type="button"
                  className={`canvas-tab ${activeTransform.mode === 'contain' && !adjustMode ? 'active' : ''}`}
                  onClick={() => { setAdjustMode(false); handleFitContain() }}
                  disabled={!canRenderImg}
                >
                  Trim (Utuh)
                </button>
                <button
                  type="button"
                  className={`canvas-tab ${adjustMode || activeTransform.mode === 'manual' ? 'active' : ''}`}
                  onClick={() => setAdjustMode(v => !v)}
                  disabled={!canRenderImg}
                >
                  Manual
                </button>
              </div>
            </div>

            {/* Substrate Material — synced with OrderContext */}
            <div className="canvas-section">
              <div className="canvas-section-title"><Icon name="layers" size="sm" /> Material Substrat</div>
              <div className="substrate-list">
                {MATERIALS.map((mat, i) => (
                  <div
                    key={i}
                    className={`substrate-item ${order.selectedMaterial === i ? 'selected' : ''}`}
                    onClick={() => updateOrder({ selectedMaterial: i })}
                  >
                    <div className="radio-dot" />
                    <span className="sub-name">{mat.name}</span>
                    {mat.badge ? (
                      <span className="badge badge-green badge-sm">{mat.badge}</span>
                    ) : (
                      <span className="sub-extra">{mat.extra > 0 ? `+${formatIDR(mat.extra)}` : ''}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Hem & Calibration */}
            <div className="canvas-section" style={{ border: 'none' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Hem Wrap Allowance</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-white)' }}>1.5 cm</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                <span style={{ color: 'var(--text-secondary)' }}>Kalibrasi Warna</span>
                <span style={{ color: 'var(--accent-light)', fontWeight: 600, fontFamily: 'monospace' }}>FOGRA39 CMYK</span>
              </div>
            </div>
          </div>

          {/* CENTER: Interactive Preview Canvas */}
          <div className="preview-center">
            <div className="preview-toolbar">
              <div className="size-indicator">
                <span className="dot" />
                {bannerW}.0 cm × {bannerH}.0 cm Trim
              </div>
              <span className="ratio-label">
                {isLandscape ? '⬛ Landscape' : '⬜ Portrait'} — Rasio {ratio}
              </span>
              <div className="preview-zoom">
                <button type="button" title="Perkecil Tampilan" onClick={() => setZoom(Math.max(50, zoom - 25))}>−</button>
                <span className="zoom-value">{zoom}%</span>
                <button type="button" title="Perbesar Tampilan" onClick={() => setZoom(Math.min(175, zoom + 25))}>+</button>
                <button type="button" title="Reset Zoom 100%" onClick={() => setZoom(100)}><Icon name="refreshCw" size="sm" /></button>
              </div>
            </div>

            {/* Ruler */}
            <div className="ruler-h">
              {hRulerTicks.map((t, i) => (
                <span key={i} className={`ruler-tick ${i === Math.floor(hRulerTicks.length / 2) ? 'center' : ''}`}>{t}</span>
              ))}
            </div>

            {/* Canvas Wrapper */}
            <div
              className={`preview-canvas-wrapper ${adjustMode ? 'adjust-active' : ''}`}
              onPointerDown={e => {
                if (!adjustMode) return
                if (e.target.closest('.preview-stage, .canvas-adjust-bar, .canvas-upload-actions, button, a, input, select')) return
                setAdjustMode(false)
              }}
              onDragOver={e => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
            >
              {/* Status Pill when Manual Adjust / Ghost Crop is active */}
              {canRenderImg && (
                <div className="canvas-crop-hint">
                  <Icon name={adjustMode ? 'crop' : 'move'} size="sm" />
                  <span>
                    {adjustMode ? (
                      <>
                        <strong>Resize &amp; Crop Manual Aktif:</strong> Tarik garis tepi putih untuk crop • Tarik 4 sudut ungu untuk resize • Seret gambar untuk geser
                      </>
                    ) : (
                      <>
                        <strong>Klik gambar</strong> untuk munculkan Resize &amp; Crop Manual • Seret untuk geser • Area luar = Transparan
                      </>
                    )}
                  </span>
                </div>
              )}

              {/* Stage Box: holds BOTH the unclipped semi-transparent ghost layer AND the clipped opaque banner canvas */}
              <div
                ref={stageRef}
                className={`preview-stage ${isLandscape ? 'landscape' : 'portrait'} ${canRenderImg ? 'draggable' : ''} ${dragState ? 'dragging' : ''}`}
                style={{
                  aspectRatio: `${bannerW} / ${bannerH}`,
                  transform: `scale(${zoom / 100})`,
                }}
                onPointerDown={e => canRenderImg && startPointerDrag(e, 'move')}
              >
                {/* LAYER 1 (OUTSIDE / GHOST LAYER): Shows the full image extending outside the banner lines as semi-transparent */}
                {canRenderImg && overlays.ghostOverflow && (
                  <div className="canvas-ghost-layer">
                    <img
                      src={imageUrl}
                      alt=""
                      aria-hidden="true"
                      className="canvas-ghost-img"
                      style={computedImgStyle}
                      onPointerDown={e => canRenderImg && startPointerDrag(e, 'move')}
                      draggable={false}
                    />
                  </div>
                )}

                {/* MANUAL CROP / RESIZE OVERLAY (4 edges crop independently, 4 corners control scale/size) */}
                {canRenderImg && adjustMode && boundsDataPx && (
                  <div className="canvas-ghost-layer" style={{ zIndex: 12 }}>
                    {/* Reference frame of full uncropped image while cropping/resizing */}
                    <div
                      className="canvas-uncropped-ref"
                      style={{
                        left: `${boundsDataPx.full.left}px`,
                        top: `${boundsDataPx.full.top}px`,
                        width: `${boundsDataPx.full.width}px`,
                        height: `${boundsDataPx.full.height}px`,
                      }}
                    />

                    {/* Active Crop / Bounds Box */}
                    <div
                      className="canvas-image-bounds is-crop-mode"
                      style={{
                        left: `${boundsDataPx.cropped.left}px`,
                        top: `${boundsDataPx.cropped.top}px`,
                        width: `${boundsDataPx.cropped.width}px`,
                        height: `${boundsDataPx.cropped.height}px`,
                      }}
                    >
                      {/* 4 Side Edge Pill Handles to Crop Left / Right / Top / Bottom independently */}
                      {['n', 's', 'w', 'e'].map(edge => (
                        <div
                          key={edge}
                          className={`crop-edge-handle edge-${edge}`}
                          title="Tarik tepi untuk memotong (crop) sisi gambar ini"
                          onPointerDown={e => startPointerDrag(e, 'crop', edge)}
                        />
                      ))}
                      {/* 4 Corner Handles for Scale / Size Control (Bigger / Smaller) */}
                      {['nw', 'ne', 'sw', 'se'].map(corner => (
                        <div
                          key={corner}
                          className={`crop-handle handle-${corner}`}
                          title="Tarik sudut untuk memperbesar / memperkecil gambar"
                          onPointerDown={e => startPointerDrag(e, 'resize', corner)}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* LAYER 2 (INSIDE BANNER): Clipped strictly to the banner dimensions at 100% opacity */}
                <div className="preview-canvas-inner">
                  {canRenderImg && (
                    <img
                      src={imageUrl}
                      alt="Preview desain"
                      className="canvas-main-img"
                      style={computedImgStyle}
                      onLoad={handleImageLoad}
                      draggable={false}
                    />
                  )}

                  {/* Non-image vector/document placeholder icon inside the banner */}
                  {imageUrl && !canRenderImg && (
                    <div className="canvas-doc-preview">
                      <div className="canvas-upload-icon">
                        <Icon name="file" size="xl" />
                      </div>
                    </div>
                  )}

                  {/* Canvas Guides (Bleed, Cut Line, Safe Zone, Grommets) */}
                  <div className="canvas-guides">
                    {overlays.bleed && <div className="bleed-zone" />}
                    {overlays.cutLine && <div className="cut-line" />}
                    {overlays.safeZone && <div className="safe-zone" />}
                    {overlays.grommets && getGrommetPositions().map((pos, i) => (
                      <div
                        key={i}
                        className="grommet-dot"
                        style={{
                          position: 'absolute',
                          left: pos.left,
                          top: pos.top,
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          background: 'var(--accent)',
                          border: '2px solid var(--accent-light)',
                          transform: 'translate(-50%, -50%)',
                          zIndex: 5,
                          opacity: 0.8,
                        }}
                      />
                    ))}
                  </div>

                  {/* Upload Icon Only inside banner (text is placed outside so narrow banners never squish text) */}
                  {!imageUrl && (
                    <div
                      className={`canvas-upload-zone ${dragOver ? 'dragover' : ''}`}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <div className="canvas-upload-icon">
                        <Icon name="upload" size="xl" />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Readable Text Outside the Banner Box (when no image or when a non-image document is loaded) */}
              {!imageUrl && (
                <div
                  className="canvas-outside-caption"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <div className="canvas-upload-text">Seret & Lepas Desain Anda di Sini</div>
                  <div className="canvas-upload-sub">atau klik untuk memilih file dari perangkat Anda</div>
                  <div className="canvas-upload-formats">JPG, PNG, WEBP, SVG, PDF, AI, PSD (Maks 50MB)</div>
                </div>
              )}

              {imageUrl && !canRenderImg && (
                <div className="canvas-outside-caption">
                  <div className="canvas-upload-text">{order.uploadedFile?.name}</div>
                  <div className="canvas-upload-sub">
                    File dokumen/vektor siap diproses oleh tim prepress pada ukuran {bannerW} × {bannerH} cm.
                  </div>
                </div>
              )}

              {/* Interactive Manual Adjust Toolbar (shown when an image is loaded) */}
              {canRenderImg && (
                <div className="canvas-adjust-bar">
                  <button
                    type="button"
                    className={`adjust-tool-btn primary-toggle ${adjustMode ? 'active' : ''}`}
                    onClick={() => setAdjustMode(v => !v)}
                  >
                    <Icon name="crop" size="sm" />
                    {adjustMode ? 'Selesai Crop' : 'Crop Manual'}
                  </button>

                  {hasCrop && (
                    <button
                      type="button"
                      className="adjust-tool-btn reset-crop-pill"
                      onClick={handleResetCrop}
                      title="Kembalikan bagian gambar yang terpotong"
                    >
                      <Icon name="refreshCw" size="sm" /> Reset Crop
                    </button>
                  )}

                  <div className="adjust-divider" />

                  <button
                    type="button"
                    className="adjust-tool-btn"
                    title="Perkecil Gambar (-10%)"
                    onClick={() => handleScalePercentChange(scalePercent - 10)}
                  >
                    <Icon name="zoomOut" size="sm" />
                  </button>
                  <span className="adjust-scale-readout">{scalePercent}%</span>
                  <button
                    type="button"
                    className="adjust-tool-btn"
                    title="Perbesar Gambar (+10%)"
                    onClick={() => handleScalePercentChange(scalePercent + 10)}
                  >
                    <Icon name="zoomIn" size="sm" />
                  </button>

                  <div className="adjust-divider" />

                  <button type="button" className="adjust-tool-btn" title="Putar 90°" onClick={handleRotate90}>
                    <Icon name="rotateCw" size="sm" />
                    <span>Putar 90°</span>
                  </button>
                  <button type="button" className="adjust-tool-btn" title="Posisikan ke Tengah" onClick={handleCenter}>
                    <Icon name="alignCenter" size="sm" />
                    <span>Tengah</span>
                  </button>
                  <button type="button" className="adjust-tool-btn" title="Penuhi Banner (Cover)" onClick={handleFitCover}>
                    <Icon name="maximize" size="sm" />
                    <span>Penuhi</span>
                  </button>
                  <button type="button" className="adjust-tool-btn" title="Muat Utuh di Dalam (Contain)" onClick={handleFitContain}>
                    <Icon name="minimize" size="sm" />
                    <span>Muat Utuh</span>
                  </button>
                </div>
              )}

              {/* Upload / Replace / History Buttons below canvas */}
              <div className="canvas-upload-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-upload-design"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Icon name="upload" size="sm" />
                  {imageUrl ? 'Ganti Desain' : 'Upload Desain'}
                </button>

                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => historyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                >
                  <Icon name="history" size="sm" />
                  Riwayat Desain ({combinedHistory.length})
                </button>

                {imageUrl && (
                  <button
                    type="button"
                    className="btn btn-outline btn-remove-design"
                    onClick={() => {
                      updateOrder({ uploadedFile: null, uploadedFileUrl: null, designTransform: null })
                      setImgNaturalSize({ w: 0, h: 0 })
                      setAdjustMode(false)
                    }}
                  >
                    <Icon name="trash" size="sm" />
                    Hapus
                  </button>
                )}

                <input
                  type="file"
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  accept=".pdf,.ai,.psd,.tiff,.tif,.svg,.eps,.jpg,.jpeg,.png,.webp,.bmp"
                  onChange={e => {
                    if (e.target.files?.[0]) handleFile(e.target.files[0])
                    e.target.value = ''
                  }}
                />
              </div>
            </div>

            {/* Border Guide Toggle Bar (Bleed, Garis Potong, Safe Art Zone, Grommet) */}
            <div className="canvas-legend" role="group" aria-label="Toggle Border Panduan Cetak">
              {[
                { key: 'bleed', tone: 'tone-green', dotColor: 'var(--green)', label: 'Bleed (1.5 cm)' },
                { key: 'cutLine', tone: 'tone-red', dotColor: 'var(--red)', label: `Garis Potong (${bannerW} × ${bannerH} cm)` },
                { key: 'safeZone', tone: 'tone-yellow', dotColor: 'var(--yellow)', label: 'Safe Art Zone' },
                { key: 'grommets', tone: 'tone-purple', dotColor: 'var(--accent)', label: 'Grommet (60 cm O.C.)' },
              ].map(item => {
                const isOn = Boolean(overlays[item.key])
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={isOn}
                    className={`legend-item legend-toggle ${item.tone} ${isOn ? 'active' : 'off'}`}
                    onClick={() => toggleOverlay(item.key)}
                    title={`${isOn ? 'Sembunyikan' : 'Tampilkan'} ${item.label}`}
                  >
                    <span className="legend-dot" style={{ background: item.dotColor }} />
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* RIGHT PANEL: Real Preflight Diagnostics & Quick Actions */}
          <div className="preview-panel">
            <div className="preview-panel-header">
              <div className="preview-panel-title"><Icon name="shield" size="sm" /> Preflight & Inspeksi</div>
              <span className={`badge badge-sm ${imageUrl ? (coveragePct >= 95 ? 'badge-green' : 'badge-yellow') : 'badge-yellow'}`}>
                {imageUrl ? (coveragePct >= 95 ? 'PASS' : 'PERIKSA CROP') : 'MENUNGGU'}
              </span>
            </div>

            <div className="preflight-section">
              <div className="preflight-section-title">File Aktif</div>
              <div style={{ fontSize: 12, color: 'var(--text-white)', fontWeight: 600, marginBottom: 2, wordBreak: 'break-word' }}>
                {order.uploadedFile?.name || '— Belum ada file —'}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {order.uploadedFile ? (order.uploadedFile.type || 'File Desain') : 'Upload atau pilih dari Riwayat Desain'}
              </div>
              {order.uploadedFile && (
                <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 2 }}>
                  {order.uploadedFile.size ? `${(order.uploadedFile.size / (1024 * 1024)).toFixed(2)} MB` : 'Tersimpan'}
                  {imgNaturalSize.w > 0 && ` • ${imgNaturalSize.w} × ${imgNaturalSize.h} px`}
                </div>
              )}
            </div>

            <div className="preflight-section">
              <div className="preflight-section-title">Pemeriksaan Diagnostik Real-Time</div>
              {[
                {
                  label: 'Resolusi Efektif',
                  value: effectiveDpi > 0 ? `${effectiveDpi} DPI` : '— DPI',
                  pass: effectiveDpi >= 72,
                },
                {
                  label: 'Area Banner Terisi',
                  value: canRenderImg ? `${coveragePct}%` : '—',
                  pass: coveragePct >= 98,
                },
                {
                  label: 'Bagian Luar Terpotong',
                  value: canRenderImg ? `${croppedOutPct}% Transparan` : '—',
                  pass: true,
                },
                {
                  label: 'Clearance Grommet',
                  value: 'Aman',
                  pass: true,
                },
              ].map((item, i) => (
                <div key={i} className="preflight-item">
                  <Icon name={item.pass ? 'check' : 'alertTriangle'} size="sm" />
                  {item.label}
                  <span
                    className="pf-value"
                    style={!item.pass ? { color: 'var(--yellow)' } : {}}
                  >
                    {item.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="preflight-section">
              <div className="preflight-section-title">Overlay Panduan Proof</div>
              {[
                ['bleed', 'Border Bleed (1.5 cm)'],
                ['cutLine', 'Border Garis Potong'],
                ['safeZone', 'Border Safe Art Zone'],
                ['grommets', 'Grommet (Setiap 60 cm)'],
                ['ghostOverflow', 'Tampilkan Area Luar (Transparan)'],
              ].map(([key, label]) => (
                <div key={key} className="overlay-toggle" onClick={() => toggleOverlay(key)}>
                  <span className="toggle-label">{label}</span>
                  <div className={`toggle-switch ${overlays[key] ? 'active' : ''}`} />
                </div>
              ))}
            </div>

            <div className="preflight-section">
              <div className="preflight-section-title">Kontrol Gambar & Perataan</div>
              <div className="alignment-grid">
                <button type="button" className="align-btn" disabled={!canRenderImg} onClick={handleFitCover}>
                  <Icon name="maximize" size="sm" /> Isi Penuh
                </button>
                <button type="button" className="align-btn" disabled={!canRenderImg} onClick={handleFitContain}>
                  <Icon name="minimize" size="sm" /> Muat Utuh
                </button>
                <button type="button" className="align-btn" disabled={!canRenderImg} onClick={handleCenter}>
                  <Icon name="alignCenter" size="sm" /> Tengah
                </button>
                <button type="button" className="align-btn" disabled={!canRenderImg} onClick={handleRotate90}>
                  <Icon name="rotateCw" size="sm" /> Putar 90°
                </button>
                <button
                  type="button"
                  className={`align-btn ${adjustMode ? 'active' : ''}`}
                  disabled={!canRenderImg}
                  onClick={() => setAdjustMode(v => !v)}
                >
                  <Icon name="crop" size="sm" /> Crop Manual
                </button>
                <button type="button" className="align-btn" disabled={!canRenderImg} onClick={handleReset}>
                  <Icon name="refreshCw" size="sm" /> Reset
                </button>
              </div>
            </div>

            <div className={`preflight-certified ${!imageUrl ? 'pending' : ''}`}>
              <Icon name={imageUrl ? 'checkCircle' : 'clock'} />
              {imageUrl ? (
                <p>
                  <strong>Proof Certified ({bannerW} × {bannerH} cm).</strong> Hanya bagian gambar di dalam garis banner yang akan dicetak.
                </p>
              ) : (
                <p><strong>Menunggu File.</strong> Upload desain Anda atau pilih dari Riwayat Desain di bawah.</p>
              )}
            </div>

            <Link to="/order" className="back-link">
              <Icon name="arrowLeft" size="sm" /> Edit Spek Lengkap di Halaman Order
            </Link>
          </div>
        </div>

        {/* DESIGN HISTORY SECTION ("Riwayat Desain") */}
        <div ref={historyRef} className="design-history-section">
          <div className="design-history-header">
            <div>
              <div className="design-history-title">
                <Icon name="history" size="md" />
                <h3>Riwayat Penggunaan Desain Banner</h3>
              </div>
              <p className="design-history-sub">
                Lihat berapa banyak desain banner yang pernah Anda gunakan dan klik desain mana saja untuk langsung memasangnya kembali ke kanvas preview.
              </p>
            </div>

            <div className="design-history-stats">
              <div className="dh-stat-card">
                <span className="dh-stat-num">{combinedHistory.length}</span>
                <span className="dh-stat-label">Total Desain Digunakan</span>
              </div>
              <div className="dh-stat-card">
                <span className="dh-stat-num">{localDesigns.length}</span>
                <span className="dh-stat-label">Desain Sesi Ini</span>
              </div>
              <div className="dh-stat-card">
                <span className="dh-stat-num">{remoteOrderCount}</span>
                <span className="dh-stat-label">Pesanan Tercetak</span>
              </div>
            </div>
          </div>

          {historyError && (
            <div className="alert alert-error" style={{ marginBottom: 14 }}>
              {historyError}
            </div>
          )}

          {loadingHistory && combinedHistory.length === 0 ? (
            <div className="design-history-empty">
              Memuat riwayat desain Anda...
            </div>
          ) : combinedHistory.length === 0 ? (
            <div className="design-history-empty">
              <Icon name="image" size="xl" />
              <div style={{ fontWeight: 600, color: 'var(--text-white)', marginTop: 8 }}>Belum Ada Riwayat Desain</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                Setiap desain banner yang Anda upload atau pesan akan tercatat di sini secara otomatis.
              </div>
            </div>
          ) : (
            <div className="design-history-grid">
              {combinedHistory.map((item, idx) => (
                <div
                  key={item.key}
                  className={`design-history-card ${item.isActive ? 'active' : ''}`}
                >
                  <div className="dh-card-thumb">
                    {item.thumbUrl ? (
                      <img src={item.thumbUrl} alt={item.name} />
                    ) : (
                      <div className="dh-card-placeholder">
                        <Icon name="file" size="lg" />
                      </div>
                    )}
                    <span className="dh-index-badge">#{idx + 1}</span>
                    <span className={`dh-status-badge ${item.isActive ? 'active' : item.source === 'remote' ? 'ordered' : ''}`}>
                      {item.badge}
                    </span>
                    {item.source === 'local' && (
                      <button
                        type="button"
                        className="dh-delete-btn"
                        title="Hapus dari riwayat sesi"
                        onClick={e => handleDeleteHistoryItem(item, e)}
                      >
                        <Icon name="trash" size="sm" />
                      </button>
                    )}
                  </div>

                  <div className="dh-card-body">
                    <div className="dh-card-name" title={item.name}>{item.name}</div>
                    <div className="dh-card-meta">
                      <span>{item.dims}</span>
                      <span>•</span>
                      <span>Banner {item.bannerDims}</span>
                    </div>
                    <button
                      type="button"
                      className={`btn btn-sm ${item.isActive ? 'btn-outline' : 'btn-primary'} dh-use-btn`}
                      disabled={loadingDesignId === item.key}
                      onClick={() => handleUseHistoryDesign(item)}
                    >
                      {loadingDesignId === item.key
                        ? 'Memuat...'
                        : item.isActive
                          ? 'Sedang Dipakai di Kanvas'
                          : 'Gunakan Desain Ini'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Approval Bar */}
        <div className="approval-bar">
          <div className="approval-score">
            <span className="score-dot" style={!imageUrl ? { background: 'var(--yellow)' } : {}} />
            <span className="score-label">Skor Preflight:</span>
            <span className="score-value">{preflightScore !== null ? `${preflightScore}/100` : '—/100'}</span>
          </div>
          {imageUrl ? (
            <Link
              to="/checkout"
              className="approve-btn"
              onClick={() => {
                if (order.selectedSize === null) {
                  updateOrder({ selectedSize: activeSizeIdx })
                }
              }}
            >
              Setujui Proof ({bannerW}×{bannerH} cm) & Lanjutkan ({formatIDR(price.total)})
              <Icon name="arrowRight" />
            </Link>
          ) : (
            <button
              type="button"
              className="approve-btn"
              disabled
              style={{ opacity: 0.5, cursor: 'not-allowed' }}
            >
              Setujui Proof ({bannerW}×{bannerH} cm) & Lanjutkan ({formatIDR(price.total)})
              <Icon name="arrowRight" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
