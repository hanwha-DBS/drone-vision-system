/* ==========================================================================
 * UI localisation for the renderer (index.html).
 *
 * Usage
 *   - Static markup: data-i18n="key" (textContent), data-i18n-html="key"
 *     (innerHTML), data-i18n-title / -placeholder / -alt / -aria-label.
 *   - Script:       t('key', { n: 3 })  → string with {n} substituted.
 *                   bindText(el, key, vars) / bindHtml(el, key, vars) /
 *                   bindAttr(el, attr, key, vars) render AND remember the key so
 *                   a later language switch re-renders the element — unless
 *                   something else has overwritten it since (e.g. a raw engine
 *                   message or a file name), in which case it is left alone.
 *                   onLangChange(fn) for anything rendered from state.
 *
 * Each entry is [ko, en, ja, zh-TW, zh-CN, es]. Korean is the source language
 * and the fallback for any missing translation.
 * ======================================================================== */
(function () {
    const LANGS = [
        { code: 'ko',    label: '한국어' },
        { code: 'en',    label: 'English' },
        { code: 'ja',    label: '日本語' },
        { code: 'zh-TW', label: '繁體中文' },
        { code: 'zh-CN', label: '简体中文' },
        { code: 'es',    label: 'Español' },
    ];
    const LANG_INDEX = Object.fromEntries(LANGS.map((l, i) => [l.code, i]));
    const STORAGE_KEY = 'dvs.uiLang';

    const D = {
        // ---------- Top bar / navigation ----------
        'common.settings':      ['설정', 'Settings', '設定', '設定', '设置', 'Ajustes'],
        'common.close':         ['닫기', 'Close', '閉じる', '關閉', '关闭', 'Cerrar'],
        'common.none':          ['없음', 'None', 'なし', '無', '无', 'Ninguno'],
        'common.unknownError':  ['알 수 없는 오류', 'Unknown error', '不明なエラー', '未知錯誤', '未知错误', 'Error desconocido'],
        'common.noResponse':    ['엔진 응답 없음', 'No response from engine', 'エンジン応答なし', '引擎無回應', '引擎无响应', 'Sin respuesta del motor'],
        'common.engineError':   ['엔진 오류', 'Engine error', 'エンジンエラー', '引擎錯誤', '引擎错误', 'Error del motor'],
        'common.language':      ['언어', 'Language', '言語', '語言', '语言', 'Idioma'],
        'unit.seconds':         ['{n}초', '{n}s', '{n}秒', '{n} 秒', '{n} 秒', '{n} s'],
        'unit.ms':              ['{n}ms', '{n} ms', '{n}ミリ秒', '{n} 毫秒', '{n} 毫秒', '{n} ms'],
        'unit.fps':             ['{n} fps', '{n} fps', '{n} fps', '{n} fps', '{n} fps', '{n} fps'],
        'snap.capturedAt':      ['{nth} · {time}', '{nth} · {time}', '{nth} · {time}', '{nth} · {time}', '{nth} · {time}', '{nth} · {time}'],
        'snap.capturedAtTrailing': ['{nth} · {time} · 분석은 뒤따라 진행 중', '{nth} · {time} · analysis in progress', '{nth} · {time} · 分析は後追いで進行中', '{nth} · {time} · 分析隨後進行中', '{nth} · {time} · 分析随后进行中', '{nth} · {time} · análisis en curso'],
        'unit.secondsWord':     ['초', 'sec', '秒', '秒', '秒', 's'],
        'nav.dashboard':        ['대시보드', 'Dashboard', 'ダッシュボード', '儀表板', '仪表板', 'Panel'],
        'nav.live':             ['실시간 관제', 'Live Monitoring', 'リアルタイム監視', '即時監控', '实时监控', 'Monitoreo en vivo'],
        'nav.events':           ['이벤트 아카이브', 'Event Archive', 'イベントアーカイブ', '事件存檔', '事件存档', 'Archivo de eventos'],
        'view.dashboard.desc':  ['현장 관제 시스템 개요', 'Site monitoring overview', '現場監視システムの概要', '現場監控系統概覽', '现场监控系统概览', 'Resumen del sistema de monitoreo'],
        'view.live.desc':       ['드론 영상 실시간 탐지 및 분석', 'Real-time detection and analysis of drone video', 'ドローン映像のリアルタイム検出・分析', '無人機影像即時偵測與分析', '无人机视频实时检测与分析', 'Detección y análisis en tiempo real del video del dron'],
        'view.events.desc':     ['위험 감지 이벤트 기록 및 상세 조회', 'Risk detection event history and details', 'リスク検知イベントの記録と詳細', '風險偵測事件紀錄與詳細查詢', '风险检测事件记录与详细查询', 'Historial y detalle de eventos de riesgo'],
        'app.quitHint':         ['더블클릭하면 프로그램을 종료합니다', 'Double-click to quit the application', 'ダブルクリックでアプリを終了します', '按兩下即可結束程式', '双击即可退出程序', 'Doble clic para salir de la aplicación'],

        // ---------- Engine banner / preparation ----------
        'engine.bannerDefault': ['AI 엔진 연결에 문제가 발생했습니다.', 'There is a problem connecting to the AI engine.', 'AIエンジンへの接続に問題が発生しました。', 'AI 引擎連線發生問題。', 'AI 引擎连接出现问题。', 'Hay un problema al conectar con el motor de IA.'],
        'engine.preparing':     ['AI 엔진을 준비하고 있습니다…', 'Preparing the AI engine…', 'AIエンジンを準備しています…', '正在準備 AI 引擎…', '正在准备 AI 引擎…', 'Preparando el motor de IA…'],
        'engine.prepFailedPct': ['실패', 'Failed', '失敗', '失敗', '失败', 'Error'],
        'engine.prepFailed':    ['AI 엔진 준비에 실패했습니다', 'Failed to prepare the AI engine', 'AIエンジンの準備に失敗しました', 'AI 引擎準備失敗', 'AI 引擎准备失败', 'No se pudo preparar el motor de IA'],
        'engine.firstInstall':  ['AI 엔진 최초 설치 중 — 모델 가중치를 내려받고 있습니다 (수 분 소요)', 'First-time AI engine setup — downloading model weights (takes a few minutes)', 'AIエンジン初回セットアップ中 — モデルの重みをダウンロードしています（数分かかります）', 'AI 引擎首次安裝中 — 正在下載模型權重（需數分鐘）', 'AI 引擎首次安装中 — 正在下载模型权重（需几分钟）', 'Primera instalación del motor de IA — descargando los pesos del modelo (tarda unos minutos)'],
        'engine.elapsed':       ['{t} 경과', '{t} elapsed', '{t} 経過', '已經過 {t}', '已用时 {t}', '{t} transcurridos'],
        'engine.connectFail':   ['AI 엔진에 연결할 수 없습니다: {msg}', 'Cannot connect to the AI engine: {msg}', 'AIエンジンに接続できません: {msg}', '無法連線至 AI 引擎：{msg}', '无法连接 AI 引擎：{msg}', 'No se puede conectar con el motor de IA: {msg}'],
        'engine.connectFailStatus': ['AI 엔진 연결 오류 — 엔진 상태를 확인해 주세요.', 'AI engine connection error — please check the engine status.', 'AIエンジン接続エラー — エンジンの状態を確認してください。', 'AI 引擎連線錯誤 — 請檢查引擎狀態。', 'AI 引擎连接错误 — 请检查引擎状态。', 'Error de conexión con el motor de IA: compruebe su estado.'],
        'engine.modelReady':    ['모델 준비가 완료되었습니다. 드론 영상을 선택해 주세요.', 'The model is ready. Please select a drone video.', 'モデルの準備が完了しました。ドローン映像を選択してください。', '模型已準備完成，請選擇無人機影片。', '模型已准备完成，请选择无人机视频。', 'El modelo está listo. Seleccione un video del dron.'],
        'engine.loadFail':      ['AI 모델 로드에 실패했습니다: {msg}', 'Failed to load the AI model: {msg}', 'AIモデルの読み込みに失敗しました: {msg}', 'AI 模型載入失敗：{msg}', 'AI 模型加载失败：{msg}', 'No se pudo cargar el modelo de IA: {msg}'],
        'engine.loadFailStatus':['AI 모델 로드 실패 — 엔진 로그를 확인해 주세요.', 'AI model load failed — please check the engine log.', 'AIモデルの読み込み失敗 — エンジンログを確認してください。', 'AI 模型載入失敗 — 請檢查引擎記錄。', 'AI 模型加载失败 — 请检查引擎日志。', 'Error al cargar el modelo de IA: revise el registro del motor.'],
        'engine.preparingStage':['AI 엔진 준비 중 — {stage}', 'Preparing AI engine — {stage}', 'AIエンジン準備中 — {stage}', 'AI 引擎準備中 — {stage}', 'AI 引擎准备中 — {stage}', 'Preparando el motor de IA — {stage}'],
        'engine.stillLoading':  ['아직 모델을 로딩 중입니다.', 'The model is still loading.', 'モデルを読み込み中です。', '模型仍在載入中。', '模型仍在加载中。', 'El modelo aún se está cargando.'],
        'engine.ready':         ['엔진 준비가 완료되었습니다. 드론 영상을 선택해 주세요.', 'The engine is ready. Please select a drone video.', 'エンジンの準備が完了しました。ドローン映像を選択してください。', '引擎已準備完成，請選擇無人機影片。', '引擎已准备完成，请选择无人机视频。', 'El motor está listo. Seleccione un video del dron.'],
        'engine.exited':        ['Python 엔진이 종료되었습니다. 코드: {code}{reason}', 'The Python engine exited. Code: {code}{reason}', 'Pythonエンジンが終了しました。コード: {code}{reason}', 'Python 引擎已結束。代碼：{code}{reason}', 'Python 引擎已退出。代码：{code}{reason}', 'El motor de Python se cerró. Código: {code}{reason}'],
        'engine.exitedDetail':  ['AI 엔진이 종료되었습니다: {detail}', 'The AI engine exited: {detail}', 'AIエンジンが終了しました: {detail}', 'AI 引擎已結束：{detail}', 'AI 引擎已退出：{detail}', 'El motor de IA se cerró: {detail}'],
        'engine.exitedUnexpected': ['AI 엔진이 예기치 않게 종료되었습니다. 앱을 재시작해 주세요.', 'The AI engine stopped unexpectedly. Please restart the app.', 'AIエンジンが予期せず終了しました。アプリを再起動してください。', 'AI 引擎意外結束，請重新啟動應用程式。', 'AI 引擎意外退出，请重新启动应用。', 'El motor de IA se detuvo inesperadamente. Reinicie la aplicación.'],
        'engine.deviceCpu':     ['CPU 모드 — 무거운 레이어(L2 SAHI / L3 VLM)는 기본 비활성화됩니다. 설정에서 강제로 켤 수 있습니다.', 'CPU mode — heavy layers (L2 SAHI / L3 VLM) are off by default. You can force them on in Settings.', 'CPUモード — 重いレイヤー（L2 SAHI / L3 VLM）は既定で無効です。設定で強制的に有効にできます。', 'CPU 模式 — 重量級層（L2 SAHI / L3 VLM）預設停用，可在設定中強制啟用。', 'CPU 模式 — 重量级层（L2 SAHI / L3 VLM）默认禁用，可在设置中强制启用。', 'Modo CPU: las capas pesadas (L2 SAHI / L3 VLM) están desactivadas por defecto. Puede forzarlas en Ajustes.'],
        'engine.deviceGpu':     ['GPU(CUDA) 모드 — 전체 레이어 사용 가능', 'GPU (CUDA) mode — all layers available', 'GPU（CUDA）モード — 全レイヤー使用可能', 'GPU（CUDA）模式 — 可使用全部層', 'GPU（CUDA）模式 — 可使用全部层', 'Modo GPU (CUDA): todas las capas disponibles'],
        // Loading stages — keyed by the engine's stage key.
        'stage.runtime_import':     ['런타임 로드', 'Load runtime', 'ランタイム読み込み', '載入執行環境', '加载运行时', 'Cargar entorno'],
        'stage.device_probe':       ['실행 디바이스 판정', 'Detect compute device', '実行デバイス判定', '判定執行裝置', '判定运行设备', 'Detectar dispositivo'],
        'stage.primary_detector':   ['기본 검출기', 'Primary detector', '基本検出器', '主要偵測器', '主检测器', 'Detector principal'],
        'stage.secondary_detector': ['보조 검출기', 'Secondary detector', '補助検出器', '輔助偵測器', '辅助检测器', 'Detector secundario'],
        'stage.fast_detector':      ['고속 검출기', 'Fast detector', '高速検出器', '高速偵測器', '高速检测器', 'Detector rápido'],
        'stage.tracker':            ['추적기 · 학습 데이터 수집', 'Tracker · training data capture', 'トラッカー · 学習データ収集', '追蹤器 · 訓練資料收集', '跟踪器 · 训练数据收集', 'Seguidor · captura de datos de entrenamiento'],
        'stage.vlm':                ['VLM 검증기', 'VLM verifier', 'VLM検証器', 'VLM 驗證器', 'VLM 验证器', 'Verificador VLM'],

        // ---------- Dashboard ----------
        'dash.riskEyebrow':     ['현재 현장 위험도', 'Current site risk', '現在の現場リスク', '目前現場風險', '当前现场风险', 'Riesgo actual del sitio'],
        'dash.engine':          ['AI 엔진', 'AI engine', 'AIエンジン', 'AI 引擎', 'AI 引擎', 'Motor de IA'],
        'dash.device':          ['실행 디바이스', 'Compute device', '実行デバイス', '執行裝置', '运行设备', 'Dispositivo'],
        'dash.profile':         ['분석 프로필', 'Analysis profile', '分析プロファイル', '分析設定檔', '分析配置', 'Perfil de análisis'],
        'dash.selectedVideo':   ['선택 영상', 'Selected video', '選択映像', '已選影片', '已选视频', 'Video seleccionado'],
        'dash.quick':           ['빠른 실행', 'Quick actions', 'クイック操作', '快速操作', '快速操作', 'Acciones rápidas'],
        'dash.quickSub':        ['실시간 관제 화면으로 이동하거나 저장된 이벤트를 확인하세요.', 'Go to live monitoring or review saved events.', 'リアルタイム監視画面へ移動するか、保存済みイベントを確認してください。', '前往即時監控畫面，或查看已儲存的事件。', '前往实时监控界面，或查看已保存的事件。', 'Vaya al monitoreo en vivo o revise los eventos guardados.'],
        'dash.startLive':       ['실시간 관제 시작', 'Start live monitoring', 'リアルタイム監視を開始', '開始即時監控', '开始实时监控', 'Iniciar monitoreo en vivo'],
        'dash.detectSettings':  ['감지 설정', 'Detection settings', '検出設定', '偵測設定', '检测设置', 'Ajustes de detección'],

        // ---------- KPIs ----------
        'kpi.persons':          ['현재 사람', 'People now', '現在の人', '目前人員', '当前人员', 'Personas ahora'],
        'kpi.vehicles':         ['현재 차량', 'Vehicles now', '現在の車両', '目前車輛', '当前车辆', 'Vehículos ahora'],
        'kpi.savedEvents':      ['저장 이벤트', 'Saved events', '保存イベント', '已存事件', '已存事件', 'Eventos guardados'],
        'kpi.events':           ['이벤트', 'Events', 'イベント', '事件', '事件', 'Eventos'],
        'kpi.snapshots':        ['스냅샷', 'Snapshots', 'スナップショット', '快照', '快照', 'Capturas'],
        'kpi.analyzed':         ['분석 완료', 'Analyzed', '分析完了', '已分析', '已分析', 'Analizadas'],
        'kpi.streamFps':        ['원본 FPS', 'Source FPS', '元映像 FPS', '原始 FPS', '原始 FPS', 'FPS de origen'],
        'kpi.inferFps':         ['추론 FPS', 'Inference FPS', '推論 FPS', '推論 FPS', '推理 FPS', 'FPS de inferencia'],

        // ---------- Mission bar ----------
        'mission.idle':         ['대기 중', 'Idle', '待機中', '待命中', '待机中', 'En espera'],
        'mission.paused':       ['일시정지됨', 'Paused', '一時停止中', '已暫停', '已暂停', 'En pausa'],
        'mission.draining':     ['잔여 분석 중', 'Finishing analysis', '残り分析中', '剩餘分析中', '剩余分析中', 'Terminando análisis'],
        'mission.live':         ['실시간 분석 중', 'Analyzing live', 'リアルタイム分析中', '即時分析中', '实时分析中', 'Analizando en vivo'],
        'mission.auto':         ['자동 분석 중', 'Auto-analyzing', '自動分析中', '自動分析中', '自动分析中', 'Análisis automático'],
        'mission.done':         ['분석 완료', 'Analysis complete', '分析完了', '分析完成', '分析完成', 'Análisis completo'],
        'mission.stopped':      ['중지됨', 'Stopped', '停止', '已停止', '已停止', 'Detenido'],
        'mission.error':        ['오류', 'Error', 'エラー', '錯誤', '错误', 'Error'],
        'mission.photoIdle':    ['사진 분석 대기', 'Waiting for photo', '写真分析待機', '等待照片分析', '等待照片分析', 'Esperando foto'],
        'meta.sampling':        ['샘플링', 'Sampling', 'サンプリング', '取樣', '采样', 'Muestreo'],
        'meta.profile':         ['프로필', 'Profile', 'プロファイル', '設定檔', '配置', 'Perfil'],
        'mode.tooltip':         ['사진: 단일 이미지 분석 / 수동: 직접 선택 / 자동: 폴더 감시 / 스트림: 스트리밍 주소 분석', 'Photo: single image / Manual: pick a file / Auto: watch a folder / Stream: analyze a stream URL', '写真: 単一画像分析 / 手動: 直接選択 / 自動: フォルダー監視 / ストリーム: ストリームURL分析', '照片：單張影像分析 / 手動：自行選擇 / 自動：監看資料夾 / 串流：分析串流網址', '照片：单张图像分析 / 手动：自行选择 / 自动：监视文件夹 / 流：分析流地址', 'Foto: una imagen / Manual: elegir archivo / Auto: vigilar carpeta / Stream: analizar URL'],
        'mode.photo':           ['사진 분석', 'Photo', '写真分析', '照片分析', '照片分析', 'Foto'],
        'mode.manual':          ['수동', 'Manual', '手動', '手動', '手动', 'Manual'],
        'mode.auto':            ['자동', 'Auto', '自動', '自動', '自动', 'Auto'],
        'mode.stream':          ['스트림', 'Stream', 'ストリーム', '串流', '流', 'Stream'],
        'modeTag.photo':        ['사진 분석', 'Photo mode', '写真分析', '照片分析', '照片分析', 'Modo foto'],
        'modeTag.manual':       ['수동 모드', 'Manual mode', '手動モード', '手動模式', '手动模式', 'Modo manual'],
        'modeTag.auto':         ['자동 모드', 'Auto mode', '自動モード', '自動模式', '自动模式', 'Modo automático'],
        'modeTag.stream':       ['스트림 모드', 'Stream mode', 'ストリームモード', '串流模式', '流模式', 'Modo stream'],
        'ctl.interval':         ['분석 간격', 'Interval', '分析間隔', '分析間隔', '分析间隔', 'Intervalo'],
        'btn.analyze':          ['드론 영상 선택 후 분석 시작', 'Select drone video & analyze', 'ドローン映像を選択して分析開始', '選擇無人機影片並開始分析', '选择无人机视频并开始分析', 'Elegir video y analizar'],
        'btn.stop':             ['분석 중지', 'Stop analysis', '分析停止', '停止分析', '停止分析', 'Detener análisis'],
        'analyze.titlePhoto':   ['사진 분석 모드 — 캡처 스냅샷의 "불러오기"로 이미지를 분석합니다', 'Photo mode — use "Load" on the Capture snapshot card to analyze an image', '写真分析モード — キャプチャスナップショットの「読み込み」で画像を分析します', '照片分析模式 — 使用擷取快照中的「載入」分析影像', '照片分析模式 — 使用捕获快照中的“加载”分析图像', 'Modo foto: use "Cargar" en la tarjeta de captura para analizar una imagen'],
        'analyze.titleAuto':    ['자동 모드 — 폴더에 새 영상이 들어오면 자동으로 분석됩니다', 'Auto mode — new videos in the folder are analyzed automatically', '自動モード — フォルダーに新しい映像が入ると自動で分析されます', '自動模式 — 資料夾中有新影片時會自動分析', '自动模式 — 文件夹中有新视频时自动分析', 'Modo automático: los videos nuevos de la carpeta se analizan solos'],
        'analyze.titleStream':  ['스트림 모드 — 스트리밍 주소를 입력한 뒤 분석을 시작합니다', 'Stream mode — enter a stream URL, then start analysis', 'ストリームモード — ストリームURLを入力してから分析を開始します', '串流模式 — 輸入串流網址後開始分析', '流模式 — 输入流地址后开始分析', 'Modo stream: introduzca una URL y luego inicie el análisis'],

        // ---------- Watch folder / stream ----------
        'watch.folder':         ['감시 폴더', 'Watch folder', '監視フォルダー', '監看資料夾', '监视文件夹', 'Carpeta vigilada'],
        'watch.notSelected':    ['선택되지 않음', 'Not selected', '未選択', '未選擇', '未选择', 'Sin seleccionar'],
        'watch.browse':         ['찾아보기', 'Browse', '参照', '瀏覽', '浏览', 'Examinar'],
        'watch.queue':          ['대기열 {n}', 'Queue {n}', '待ち行列 {n}', '佇列 {n}', '队列 {n}', 'Cola {n}'],
        'watch.lastDetected':   ['최근 감지: {name}', 'Last detected: {name}', '最新検出: {name}', '最近偵測：{name}', '最近检测：{name}', 'Último detectado: {name}'],
        'watch.dialogTitle':    ['감시할 폴더 선택', 'Select a folder to watch', '監視するフォルダーを選択', '選擇要監看的資料夾', '选择要监视的文件夹', 'Seleccione una carpeta para vigilar'],
        'stream.url':           ['스트림 주소', 'Stream URL', 'ストリームURL', '串流網址', '流地址', 'URL del stream'],
        'stream.placeholder':   ['rtsp://… 또는 http://… 스트리밍 주소를 입력하세요', 'Enter a stream URL: rtsp://… or http://…', 'rtsp://… または http://… のストリームURLを入力してください', '請輸入 rtsp://… 或 http://… 串流網址', '请输入 rtsp://… 或 http://… 流地址', 'Introduzca una URL rtsp://… o http://…'],
        'stream.hint':          ['시작을 누르면 실시간 드론 영상에 스트리밍되며 분석이 시작됩니다.', 'Press start to stream the live drone video and begin analysis.', '開始を押すとドローン映像のストリーミングと分析が始まります。', '按下開始即會串流即時無人機影像並開始分析。', '按下开始即串流实时无人机视频并开始分析。', 'Pulse iniciar para transmitir el video del dron y comenzar el análisis.'],
        'stream.default':       ['스트림', 'Stream', 'ストリーム', '串流', '流', 'Stream'],

        // ---------- Live viewer ----------
        'live.title':           ['실시간 드론 영상', 'Live drone video', 'ドローン映像（ライブ）', '即時無人機影像', '实时无人机视频', 'Video del dron en vivo'],
        'live.streamAlt':       ['실시간 스트림', 'Live stream', 'ライブストリーム', '即時串流', '实时流', 'Stream en vivo'],
        'live.preparing':       ['Python 엔진과 모델을 준비하고 있습니다.', 'Preparing the Python engine and models.', 'Pythonエンジンとモデルを準備しています。', '正在準備 Python 引擎與模型。', '正在准备 Python 引擎与模型。', 'Preparando el motor de Python y los modelos.'],
        'live.pauseTitle':      ['일시정지 / 재개', 'Pause / resume', '一時停止 / 再開', '暫停 / 繼續', '暂停 / 继续', 'Pausar / reanudar'],
        'live.pause':           ['일시정지', 'Pause', '一時停止', '暫停', '暂停', 'Pausar'],
        'live.resume':          ['재개', 'Resume', '再開', '繼續', '继续', 'Reanudar'],
        'live.captureTitle':    ['현재 프레임 캡처 후 분석 (일시정지 중)', 'Capture and analyze the current frame (while paused)', '現在のフレームをキャプチャして分析（一時停止中）', '擷取目前畫面並分析（暫停時）', '捕获当前帧并分析（暂停时）', 'Capturar y analizar el fotograma actual (en pausa)'],
        'live.seekTitle':       ['클릭하거나 드래그해 분석 위치를 이동합니다', 'Click or drag to move the analysis position', 'クリックまたはドラッグで分析位置を移動します', '點擊或拖曳以移動分析位置', '点击或拖动以移动分析位置', 'Haga clic o arrastre para mover la posición'],

        // ---------- Progress / status line ----------
        'progress.paused':      ['일시정지됨', 'Paused', '一時停止中', '已暫停', '已暂停', 'En pausa'],
        'progress.draining':    ['남은 스냅샷 분석 중', 'Analyzing remaining snapshots', '残りのスナップショットを分析中', '正在分析剩餘快照', '正在分析剩余快照', 'Analizando capturas restantes'],
        'progress.live':        ['실시간 분석 중', 'Analyzing live', 'リアルタイム分析中', '即時分析中', '实时分析中', 'Analizando en vivo'],
        'progress.playbackDraining': ['재생 완료 · 남은 스냅샷 분석 중', 'Playback done · analyzing remaining snapshots', '再生完了 · 残りのスナップショットを分析中', '播放完成 · 正在分析剩餘快照', '播放完成 · 正在分析剩余快照', 'Reproducción terminada · analizando capturas restantes'],
        'progress.doneInteractive': ['분석 완료 · 위치 이동/캡처 가능', 'Done · seek or capture available', '分析完了 · 位置移動/キャプチャ可能', '分析完成 · 可移動位置/擷取', '分析完成 · 可移动位置/捕获', 'Completo · puede buscar o capturar'],
        'progress.start':       ['분석 시작', 'Starting analysis', '分析開始', '開始分析', '开始分析', 'Iniciando análisis'],
        'status.paused':        ['일시정지 — 진행바를 드래그해 위치를 옮긴 뒤 재개할 수 있습니다.', 'Paused — drag the progress bar to a new position, then resume.', '一時停止中 — 進行バーをドラッグして位置を移動してから再開できます。', '已暫停 — 可拖曳進度列移動位置後再繼續。', '已暂停 — 可拖动进度条移动位置后继续。', 'En pausa: arrastre la barra de progreso a otra posición y reanude.'],
        'status.draining':      ['재생 완료 · 남은 스냅샷 {n}장을 분석하고 있습니다.', 'Playback done · analyzing {n} remaining snapshot(s).', '再生完了 · 残り {n} 枚のスナップショットを分析しています。', '播放完成 · 正在分析剩餘 {n} 張快照。', '播放完成 · 正在分析剩余 {n} 张快照。', 'Reproducción terminada · analizando {n} captura(s) restante(s).'],
        'status.liveStream':    ['실시간 스트림 수신 중 · {n}초 간격 스냅샷 분석 수행 중.', 'Receiving live stream · analyzing a snapshot every {n}s.', 'ライブストリーム受信中 · {n} 秒間隔でスナップショットを分析中。', '正在接收即時串流 · 每 {n} 秒分析一張快照。', '正在接收实时流 · 每 {n} 秒分析一张快照。', 'Recibiendo stream en vivo · analizando una captura cada {n} s.'],
        'status.liveFile':      ['원본 영상은 1배속 재생 중, {n}초 간격 스냅샷 분석 수행 중.', 'Playing source video at 1× · analyzing a snapshot every {n}s.', '元映像を等倍再生中、{n} 秒間隔でスナップショットを分析中。', '原始影片以 1 倍速播放中，每 {n} 秒分析一張快照。', '原始视频以 1 倍速播放中，每 {n} 秒分析一张快照。', 'Reproduciendo el video a 1× · analizando una captura cada {n} s.'],
        'status.doneInteractive': ['분석 완료 · 총 {n}회 · 진행바를 옮겨 재개하거나 캡처할 수 있습니다.', 'Analysis done · {n} total · move the progress bar to resume or capture.', '分析完了 · 合計 {n} 回 · 進行バーを動かして再開またはキャプチャできます。', '分析完成 · 共 {n} 次 · 可移動進度列以繼續或擷取。', '分析完成 · 共 {n} 次 · 可移动进度条以继续或捕获。', 'Análisis completo · {n} en total · mueva la barra para reanudar o capturar.'],
        'status.done':          ['분석 완료 · 총 {n}회 분석.', 'Analysis complete · {n} analyses in total.', '分析完了 · 合計 {n} 回分析。', '分析完成 · 共分析 {n} 次。', '分析完成 · 共分析 {n} 次。', 'Análisis completo · {n} análisis en total.'],
        'status.stoppedByUser': ['사용자 요청으로 분석을 중지했습니다.', 'Analysis stopped at your request.', 'ユーザーの要求により分析を停止しました。', '已依使用者要求停止分析。', '已按用户请求停止分析。', 'Análisis detenido a petición del usuario.'],
        'status.analysisError': ['분석 중 오류: {msg}', 'Error during analysis: {msg}', '分析中のエラー: {msg}', '分析時發生錯誤：{msg}', '分析时出错：{msg}', 'Error durante el análisis: {msg}'],
        'status.settingsLoadFail': ['설정을 불러오지 못했습니다: {msg}', 'Could not load settings: {msg}', '設定を読み込めませんでした: {msg}', '無法載入設定：{msg}', '无法加载设置：{msg}', 'No se pudieron cargar los ajustes: {msg}'],
        'status.settingsSaved': ['설정을 저장했습니다. (즉시 적용 · 다음 분석부터 간격 반영)', 'Settings saved. (Applied now · interval takes effect from the next analysis)', '設定を保存しました。（即時反映 · 間隔は次の分析から反映）', '設定已儲存。（立即套用 · 間隔自下次分析起生效）', '设置已保存。（立即生效 · 间隔从下次分析起生效）', 'Ajustes guardados. (Aplicados ya · el intervalo rige desde el próximo análisis)'],
        'status.photoMode':     ['사진 분석 모드 — 캡처 스냅샷의 "불러오기"로 이미지를 선택하면 즉시 분석합니다.', 'Photo mode — pick an image with "Load" on the Capture snapshot card to analyze it immediately.', '写真分析モード — キャプチャスナップショットの「読み込み」で画像を選ぶとすぐに分析します。', '照片分析模式 — 在擷取快照中以「載入」選擇影像即會立即分析。', '照片分析模式 — 在捕获快照中用“加载”选择图像即可立即分析。', 'Modo foto: elija una imagen con "Cargar" en la tarjeta de captura para analizarla al instante.'],
        'status.streamMode':    ['스트림 모드 — 스트리밍 주소를 입력하고 분석 시작을 누르세요.', 'Stream mode — enter a stream URL and press start.', 'ストリームモード — ストリームURLを入力して分析開始を押してください。', '串流模式 — 請輸入串流網址並按下開始分析。', '流模式 — 请输入流地址并点击开始分析。', 'Modo stream: introduzca la URL y pulse iniciar.'],
        'status.autoWatch':     ['자동 감시 시작 — {folder} · 폴더 내 {total}개 중 미처리 후보 {n}개', 'Auto watch started — {folder} · {n} unprocessed of {total} in folder', '自動監視開始 — {folder} · フォルダー内 {total} 件中、未処理 {n} 件', '自動監看已開始 — {folder} · 資料夾內 {total} 個中有 {n} 個未處理', '自动监视已开始 — {folder} · 文件夹内 {total} 个中有 {n} 个未处理', 'Vigilancia automática iniciada — {folder} · {n} sin procesar de {total}'],
        'status.autoWatchRestored': ['자동 감시 복원 — {folder} · 폴더 내 {total}개 중 미처리 후보 {n}개', 'Auto watch restored — {folder} · {n} unprocessed of {total} in folder', '自動監視を復元 — {folder} · フォルダー内 {total} 件中、未処理 {n} 件', '自動監看已還原 — {folder} · 資料夾內 {total} 個中有 {n} 個未處理', '自动监视已恢复 — {folder} · 文件夹内 {total} 个中有 {n} 个未处理', 'Vigilancia automática restaurada — {folder} · {n} sin procesar de {total}'],
        'status.watchFail':     ['감시 시작 실패: {msg}', 'Failed to start watching: {msg}', '監視の開始に失敗: {msg}', '監看啟動失敗：{msg}', '监视启动失败：{msg}', 'No se pudo iniciar la vigilancia: {msg}'],
        'status.autoPickFolder':['자동 모드 — 먼저 감시할 폴더를 선택해 주세요.', 'Auto mode — please select a folder to watch first.', '自動モード — まず監視するフォルダーを選択してください。', '自動模式 — 請先選擇要監看的資料夾。', '自动模式 — 请先选择要监视的文件夹。', 'Modo automático: primero seleccione una carpeta para vigilar.'],
        'status.manualMode':    ['수동 모드 — 분석 시작 버튼으로 영상을 직접 선택하세요.', 'Manual mode — use the start button to pick a video.', '手動モード — 分析開始ボタンで映像を直接選択してください。', '手動模式 — 請以開始分析按鈕自行選擇影片。', '手动模式 — 请用开始分析按钮自行选择视频。', 'Modo manual: use el botón de inicio para elegir un video.'],
        'status.autoStart':     ['자동 분석 시작 — {name}', 'Auto analysis started — {name}', '自動分析開始 — {name}', '自動分析開始 — {name}', '自动分析开始 — {name}', 'Análisis automático iniciado — {name}'],
        'status.streamConnecting': ['스트림 연결 중 — {url} · 실시간 영상과 함께 분석을 시작합니다.', 'Connecting to stream — {url} · analysis starts with the live video.', 'ストリーム接続中 — {url} · ライブ映像とともに分析を開始します。', '正在連線串流 — {url} · 將隨即時影像開始分析。', '正在连接流 — {url} · 将随实时视频开始分析。', 'Conectando al stream — {url} · el análisis comienza con el video en vivo.'],
        'status.fileStart':     ['원본 영상 재생과 함께 스냅샷 분석을 시작합니다.', 'Starting snapshot analysis alongside source video playback.', '元映像の再生とともにスナップショット分析を開始します。', '隨原始影片播放開始快照分析。', '随原始视频播放开始快照分析。', 'Iniciando el análisis de capturas junto con la reproducción.'],
        'status.autoFail':      ['자동 분석 실패 ({name}): {msg}', 'Auto analysis failed ({name}): {msg}', '自動分析失敗（{name}）: {msg}', '自動分析失敗（{name}）：{msg}', '自动分析失败（{name}）：{msg}', 'Falló el análisis automático ({name}): {msg}'],
        'status.watchStart':    ['감시 시작 — {folder} · 폴더 내 {n}개 영상 검사 시작 (이미 분석한 파일은 자동 제외)', 'Watching — {folder} · checking {n} video(s) in folder (already analyzed files are skipped)', '監視開始 — {folder} · フォルダー内 {n} 件の映像を検査開始（分析済みファイルは自動除外）', '開始監看 — {folder} · 開始檢查資料夾內 {n} 部影片（已分析的檔案自動略過）', '开始监视 — {folder} · 开始检查文件夹内 {n} 个视频（已分析文件自动跳过）', 'Vigilando — {folder} · revisando {n} video(s) (se omiten los ya analizados)'],
        'status.streamUrlRequired': ['스트리밍 주소를 입력해 주세요.', 'Please enter a stream URL.', 'ストリームURLを入力してください。', '請輸入串流網址。', '请输入流地址。', 'Introduzca una URL de stream.'],
        'status.streamFail':    ['스트림 시작 실패: {msg}', 'Failed to start stream: {msg}', 'ストリームの開始に失敗: {msg}', '串流啟動失敗：{msg}', '流启动失败：{msg}', 'No se pudo iniciar el stream: {msg}'],
        'status.selectCancelled': ['영상 선택을 취소했습니다.', 'Video selection cancelled.', '映像の選択をキャンセルしました。', '已取消選擇影片。', '已取消选择视频。', 'Selección de video cancelada.'],
        'status.startFail':     ['분석 시작 실패: {msg}', 'Failed to start analysis: {msg}', '分析の開始に失敗: {msg}', '分析啟動失敗：{msg}', '分析启动失败：{msg}', 'No se pudo iniciar el análisis: {msg}'],
        'status.captureOk':     ['현재 프레임을 캡처해 분석을 시작했습니다.', 'Captured the current frame and started analysis.', '現在のフレームをキャプチャして分析を開始しました。', '已擷取目前畫面並開始分析。', '已捕获当前帧并开始分析。', 'Fotograma capturado; análisis iniciado.'],
        'status.captureFail':   ['캡처 실패: {msg}', 'Capture failed: {msg}', 'キャプチャ失敗: {msg}', '擷取失敗：{msg}', '捕获失败：{msg}', 'Error de captura: {msg}'],
        'status.imageAnalyzing':['이미지를 분석하고 있습니다…', 'Analyzing image…', '画像を分析しています…', '正在分析影像…', '正在分析图像…', 'Analizando imagen…'],
        'status.imageFail':     ['이미지 분석 실패: {msg}', 'Image analysis failed: {msg}', '画像分析失敗: {msg}', '影像分析失敗：{msg}', '图像分析失败：{msg}', 'Falló el análisis de imagen: {msg}'],
        'status.photoDone':     ['사진 분석 완료 · 사람 {p} · 차량 {v}', 'Photo analyzed · people {p} · vehicles {v}', '写真分析完了 · 人 {p} · 車両 {v}', '照片分析完成 · 人員 {p} · 車輛 {v}', '照片分析完成 · 人员 {p} · 车辆 {v}', 'Foto analizada · personas {p} · vehículos {v}'],
        'status.stoppedAuto':   ['분석 중지 — 대기열을 비웠습니다. 새 영상이 도착하면 다시 분석합니다.', 'Analysis stopped — queue cleared. New videos will be analyzed when they arrive.', '分析停止 — 待ち行列を空にしました。新しい映像が届くと再び分析します。', '已停止分析 — 已清空佇列，新影片抵達時會再次分析。', '已停止分析 — 已清空队列，新视频到达时会再次分析。', 'Análisis detenido: cola vaciada. Los videos nuevos se analizarán al llegar.'],
        'status.stoppedReset':  ['분석을 중지하고 화면을 초기화했습니다.', 'Analysis stopped and screen reset.', '分析を停止し、画面を初期化しました。', '已停止分析並重設畫面。', '已停止分析并重置界面。', 'Análisis detenido y pantalla reiniciada.'],
        'status.stopFail':      ['중지 요청 실패: {msg}', 'Stop request failed: {msg}', '停止要求に失敗: {msg}', '停止要求失敗：{msg}', '停止请求失败：{msg}', 'Falló la solicitud de detención: {msg}'],
        'status.noFolder':      ['열 수 있는 저장 폴더가 아직 없습니다.', 'There is no output folder to open yet.', '開ける保存フォルダーはまだありません。', '目前尚無可開啟的儲存資料夾。', '目前还没有可打开的保存文件夹。', 'Aún no hay carpeta de resultados que abrir.'],
        'status.openFolderFail':['폴더 열기 실패: {msg}', 'Failed to open folder: {msg}', 'フォルダーを開けませんでした: {msg}', '開啟資料夾失敗：{msg}', '打开文件夹失败：{msg}', 'No se pudo abrir la carpeta: {msg}'],

        // ---------- Risk ----------
        'risk.clear':           ['안전', 'Clear', '安全', '安全', '安全', 'Seguro'],
        'risk.notice':          ['주의', 'Notice', '注意', '注意', '注意', 'Aviso'],
        'risk.warning':         ['경고', 'Warning', '警告', '警告', '警告', 'Advertencia'],
        'risk.critical':        ['위급', 'Critical', '危険', '危急', '危急', 'Crítico'],
        'risk.summary.clear':   ['현재 감지된 사람이나 차량이 없습니다.', 'No people or vehicles currently detected.', '現在、人や車両は検出されていません。', '目前未偵測到人員或車輛。', '当前未检测到人员或车辆。', 'No se detectan personas ni vehículos.'],
        'risk.summary.notice':  ['차량이 감지되었습니다.', 'Vehicle detected.', '車両が検出されました。', '偵測到車輛。', '检测到车辆。', 'Vehículo detectado.'],
        'risk.summary.warning': ['사람이 감지되었습니다.', 'Person detected.', '人が検出されました。', '偵測到人員。', '检测到人员。', 'Persona detectada.'],
        'risk.summary.critical':['사람과 차량이 동시에 감지되었습니다.', 'People and vehicles detected together.', '人と車両が同時に検出されました。', '同時偵測到人員與車輛。', '同时检测到人员与车辆。', 'Personas y vehículos detectados a la vez.'],
        'toast.notice':         ['주의 단계 감지', 'Notice-level detection', '注意レベルを検出', '偵測到注意等級', '检测到注意级别', 'Detección de nivel aviso'],
        'toast.warning':        ['경고 단계 감지', 'Warning-level detection', '警告レベルを検出', '偵測到警告等級', '检测到警告级别', 'Detección de nivel advertencia'],
        'toast.critical':       ['위급 상황 감지', 'Critical situation detected', '危険な状況を検出', '偵測到危急狀況', '检测到危急情况', 'Situación crítica detectada'],
        'toast.event':          ['감지 이벤트', 'Detection event', '検出イベント', '偵測事件', '检测事件', 'Evento de detección'],
        'toast.body':           ['화면 우측 패널과 이벤트 아카이브에서 상세 정보를 확인하세요.', 'See the right panel and the event archive for details.', '画面右側のパネルとイベントアーカイブで詳細を確認してください。', '請於畫面右側面板與事件存檔查看詳細資訊。', '请在界面右侧面板与事件存档中查看详细信息。', 'Consulte el panel derecho y el archivo de eventos para más detalles.'],
        'toast.newVideo':       ['새 영상 감지', 'New video detected', '新しい映像を検出', '偵測到新影片', '检测到新视频', 'Nuevo video detectado'],
        'toast.queued':         ['자동 분석 큐에 추가했습니다.', 'Added to the auto-analysis queue.', '自動分析キューに追加しました。', '已加入自動分析佇列。', '已加入自动分析队列。', 'Añadido a la cola de análisis automático.'],

        // ---------- Geo ----------
        'geo.title':            ['탐지 위치 좌표', 'Detection coordinates', '検出位置の座標', '偵測位置座標', '检测位置坐标', 'Coordenadas de detección'],
        'geo.sub':              ['탐지된 사람·차량의 추정 지리좌표', 'Estimated geo-coordinates of detected people and vehicles', '検出された人・車両の推定地理座標', '偵測到的人員與車輛之估計地理座標', '检测到的人员与车辆的估计地理坐标', 'Coordenadas estimadas de personas y vehículos detectados'],
        'geo.est':              ['추정', 'Est.', '推定', '估計', '估计', 'Est.'],
        'geo.type':             ['종류', 'Type', '種類', '類型', '类型', 'Tipo'],
        'geo.conf':             ['신뢰도', 'Conf.', '信頼度', '信賴度', '置信度', 'Conf.'],
        'geo.lat':              ['위도', 'Lat', '緯度', '緯度', '纬度', 'Lat'],
        'geo.lon':              ['경도', 'Lon', '経度', '經度', '经度', 'Lon'],
        'geo.alt':              ['고도(m)', 'Alt (m)', '高度(m)', '高度(m)', '高度(m)', 'Alt (m)'],
        'geo.empty':            ['탐지된 대상이 없습니다.', 'No targets detected.', '検出された対象はありません。', '未偵測到目標。', '未检测到目标。', 'No se detectaron objetivos.'],
        'geo.horizon':          ['지평선 부근 · 산출 불가', 'Near horizon · cannot compute', '地平線付近 · 算出不可', '接近地平線 · 無法計算', '接近地平线 · 无法计算', 'Cerca del horizonte · no calculable'],
        'geoSet.title':         ['좌표 설정', 'Coordinate settings', '座標設定', '座標設定', '坐标设置', 'Ajustes de coordenadas'],
        'geoSet.sub':           ['드론 텔레메트리 · 좌표 산출 기준', 'Drone telemetry · basis for coordinates', 'ドローンテレメトリー · 座標算出の基準', '無人機遙測 · 座標計算基準', '无人机遥测 · 坐标计算基准', 'Telemetría del dron · base de cálculo'],
        'geoSet.show':          ['좌표 표시', 'Show coordinates', '座標を表示', '顯示座標', '显示坐标', 'Mostrar coordenadas'],
        'geoSet.note':          ['가정 텔레메트리 기반 · 측량 정확도 아님', 'Based on assumed telemetry · not survey-grade', '仮定テレメトリーに基づく · 測量精度ではありません', '基於假設遙測 · 非測量精度', '基于假设遥测 · 非测量精度', 'Basado en telemetría supuesta · sin precisión topográfica'],
        'geoSet.summary':       ['드론 텔레메트리 (DJI Pilot 값 입력 → 실제 위치로 테스트)', 'Drone telemetry (enter DJI Pilot values → test with real position)', 'ドローンテレメトリー（DJI Pilotの値を入力 → 実位置でテスト）', '無人機遙測（輸入 DJI Pilot 數值 → 以實際位置測試）', '无人机遥测（输入 DJI Pilot 数值 → 用实际位置测试）', 'Telemetría del dron (valores de DJI Pilot → prueba con posición real)'],
        'tele.agl':             ['고도 AGL(m)', 'Altitude AGL (m)', '対地高度 AGL(m)', '離地高度 AGL(m)', '离地高度 AGL(m)', 'Altitud AGL (m)'],
        'tele.heading':         ['방위(°)', 'Heading (°)', '方位(°)', '方位(°)', '方位(°)', 'Rumbo (°)'],
        'tele.pitch':           ['짐벌각(°)', 'Gimbal pitch (°)', 'ジンバル角(°)', '雲台角(°)', '云台角(°)', 'Cabeceo gimbal (°)'],
        'tele.vfov':            ['수직화각(°)', 'Vertical FOV (°)', '垂直画角(°)', '垂直視角(°)', '垂直视场角(°)', 'FOV vertical (°)'],
        'label.person':         ['사람', 'Person', '人', '人員', '人员', 'Persona'],
        'label.vehicle':        ['차량', 'Vehicle', '車両', '車輛', '车辆', 'Vehículo'],

        // ---------- Snapshot card / gauge ----------
        'snap.title':           ['캡처 스냅샷', 'Capture snapshot', 'キャプチャスナップショット', '擷取快照', '捕获快照', 'Captura'],
        'snap.none':            ['아직 캡처된 스냅샷이 없습니다.', 'No snapshots captured yet.', 'まだキャプチャされたスナップショットはありません。', '尚無擷取的快照。', '尚无捕获的快照。', 'Aún no hay capturas.'],
        'snap.waitingFirst':    ['첫 스냅샷을 기다리는 중입니다.', 'Waiting for the first snapshot.', '最初のスナップショットを待っています。', '正在等待第一張快照。', '正在等待第一张快照。', 'Esperando la primera captura.'],
        'snap.waitingCell':     ['스냅샷 대기 중…', 'Waiting for snapshot…', 'スナップショット待機中…', '等待快照中…', '等待快照中…', 'Esperando captura…'],
        'snap.nth':             ['{n}번째 캡처', 'capture #{n}', '{n}番目のキャプチャ', '第 {n} 張擷取', '第 {n} 张捕获', 'captura n.º {n}'],
        'snap.analysisTrailing':['분석은 뒤따라 진행 중', 'analysis in progress', '分析は後追いで進行中', '分析隨後進行中', '分析随后进行中', 'análisis en curso'],
        'snap.analyzing':       ['{name} · 분석 중…', '{name} · analyzing…', '{name} · 分析中…', '{name} · 分析中…', '{name} · 分析中…', '{name} · analizando…'],
        'snap.analyzed':        ['{name} · 분석 완료', '{name} · analyzed', '{name} · 分析完了', '{name} · 分析完成', '{name} · 分析完成', '{name} · analizada'],
        'snap.load':            ['불러오기', 'Load', '読み込み', '載入', '加载', 'Cargar'],
        'snap.loadTitle':       ['이미지를 불러와 즉시 분석합니다', 'Load an image and analyze it immediately', '画像を読み込んで即座に分析します', '載入影像並立即分析', '加载图像并立即分析', 'Cargar una imagen y analizarla al instante'],
        'snap.tabRaw':          ['원본', 'Raw', '元画像', '原始', '原始', 'Original'],
        'snap.tabAnnotated':    ['분석', 'Analyzed', '分析', '分析', '分析', 'Análisis'],
        'snap.tabSplit':        ['분할', 'Split', '分割', '分割', '分割', 'Dividido'],
        'snap.rawAlt':          ['원본 스냅샷', 'Raw snapshot', '元のスナップショット', '原始快照', '原始快照', 'Captura original'],
        'snap.resultAlt':       ['분석 결과', 'Analysis result', '分析結果', '分析結果', '分析结果', 'Resultado del análisis'],
        'snap.fallback':        ['스냅샷', 'Snapshot', 'スナップショット', '快照', '快照', 'Captura'],
        'snap.progressAnalyzing': ['캡처 {c}장 · {now}', 'Captured {c} · {now}', 'キャプチャ {c} 枚 · {now}', '已擷取 {c} 張 · {now}', '已捕获 {c} 张 · {now}', 'Capturadas {c} · {now}'],
        'snap.progressNow':     ['{n}번째 분석 중', 'analyzing #{n}', '{n} 番目を分析中', '正在分析第 {n} 張', '正在分析第 {n} 张', 'analizando n.º {n}'],
        'snap.progressDone':    ['캡처 {c}장 · {a}장 분석 완료', 'Captured {c} · {a} analyzed', 'キャプチャ {c} 枚 · {a} 枚分析完了', '已擷取 {c} 張 · 已分析 {a} 張', '已捕获 {c} 张 · 已分析 {a} 张', 'Capturadas {c} · {a} analizadas'],
        'snap.progressQueued':  [' · 대기 {n}장', ' · {n} queued', ' · 待機 {n} 枚', ' · 等待 {n} 張', ' · 等待 {n} 张', ' · {n} en cola'],
        'snap.progressLost':    [' · 미분석 {n}장', ' · {n} skipped', ' · 未分析 {n} 枚', ' · 未分析 {n} 張', ' · 未分析 {n} 张', ' · {n} sin analizar'],
        'gauge.capture':        ['캡처', 'Capture', 'キャプチャ', '擷取', '捕获', 'Captura'],
        'gauge.analysis':       ['분석', 'Analysis', '分析', '分析', '分析', 'Análisis'],
        'gauge.captured':       ['{n}장', '{n}', '{n} 枚', '{n} 張', '{n} 张', '{n}'],
        'gauge.done':           ['{n} 완료', '{n} done', '{n} 完了', '{n} 完成', '{n} 完成', '{n} listas'],
        'gauge.detected':       ['감지 {n}', '{n} detected', '検出 {n}', '偵測 {n}', '检测 {n}', '{n} detectadas'],
        'gauge.unanalyzed':     ['미분석 {n}', '{n} skipped', '未分析 {n}', '未分析 {n}', '未分析 {n}', '{n} sin analizar'],
        'gauge.r0':             ['감지 없음', 'No detection', '検出なし', '無偵測', '无检测', 'Sin detección'],
        'gauge.r1':             ['차량 감지', 'Vehicle detected', '車両検出', '偵測到車輛', '检测到车辆', 'Vehículo detectado'],
        'gauge.r2':             ['사람 감지', 'Person detected', '人検出', '偵測到人員', '检测到人员', 'Persona detectada'],
        'gauge.r3':             ['사람+차량 감지', 'Person + vehicle detected', '人+車両検出', '偵測到人員+車輛', '检测到人员+车辆', 'Persona + vehículo detectados'],
        'gauge.tipOne':         ['{i}번째 · {risk}', '#{i} · {risk}', '{i}番目 · {risk}', '第 {i} 張 · {risk}', '第 {i} 张 · {risk}', 'n.º {i} · {risk}'],
        'gauge.tipRange':       ['{i}~{j}번째 · 최고 {risk}', '#{i}–{j} · worst: {risk}', '{i}〜{j}番目 · 最大 {risk}', '第 {i}~{j} 張 · 最高 {risk}', '第 {i}~{j} 张 · 最高 {risk}', 'n.º {i}–{j} · máx.: {risk}'],
        'gauge.tipSkipped':     ['{i}번째 · 미분석(대기열 초과)', '#{i} · not analyzed (queue overflow)', '{i}番目 · 未分析（待ち行列超過）', '第 {i} 張 · 未分析（佇列已滿）', '第 {i} 张 · 未分析（队列已满）', 'n.º {i} · sin analizar (cola llena)'],
        'gauge.tipPending':     ['{i}번째 · 분석 대기', '#{i} · waiting for analysis', '{i}番目 · 分析待ち', '第 {i} 張 · 等待分析', '第 {i} 张 · 等待分析', 'n.º {i} · esperando análisis'],
        'gauge.tipNotCaptured': ['{i}번째 · 미캡처', '#{i} · not captured', '{i}番目 · 未キャプチャ', '第 {i} 張 · 未擷取', '第 {i} 张 · 未捕获', 'n.º {i} · sin capturar'],
        'legend.none':          ['감지 없음', 'None', '検出なし', '無偵測', '无检测', 'Nada'],
        'legend.both':          ['사람+차량', 'Person+vehicle', '人+車両', '人員+車輛', '人员+车辆', 'Persona+vehículo'],
        'legend.pending':       ['분석 대기', 'Pending', '分析待ち', '等待分析', '等待分析', 'Pendiente'],
        'legend.skipped':       ['미분석', 'Skipped', '未分析', '未分析', '未分析', 'Omitida'],

        // ---------- Events ----------
        'events.savedHint':     ['감지 결과는 results/events 폴더에 저장됩니다.', 'Detection results are saved to the results/events folder.', '検出結果は results/events フォルダーに保存されます。', '偵測結果會儲存在 results/events 資料夾。', '检测结果保存在 results/events 文件夹。', 'Los resultados se guardan en la carpeta results/events.'],
        'events.openFolder':    ['저장 폴더 열기', 'Open output folder', '保存フォルダーを開く', '開啟儲存資料夾', '打开保存文件夹', 'Abrir carpeta'],
        'events.empty':         ['아직 저장된 이벤트가 없습니다.', 'No saved events yet.', 'まだ保存されたイベントはありません。', '尚無已儲存的事件。', '尚无已保存的事件。', 'Aún no hay eventos guardados.'],
        'events.waiting':       ['이벤트 대기 중...', 'Waiting for events...', 'イベント待機中...', '等待事件中...', '等待事件中...', 'Esperando eventos...'],
        'events.latest':        ['최근 이벤트: {name}', 'Latest event: {name}', '最新イベント: {name}', '最近事件：{name}', '最近事件：{name}', 'Último evento: {name}'],
        'events.folder':        ['저장 폴더: {dir}', 'Output folder: {dir}', '保存フォルダー: {dir}', '儲存資料夾：{dir}', '保存文件夹：{dir}', 'Carpeta: {dir}'],

        // ---------- Image modal ----------
        'modal.zoomTitle':      ['이미지 확대 보기', 'Image viewer', '画像拡大表示', '影像放大檢視', '图像放大查看', 'Visor de imagen'],
        'modal.zoomOut':        ['축소 (휠 아래로)', 'Zoom out (scroll down)', '縮小（ホイール下）', '縮小（滾輪向下）', '缩小（滚轮向下）', 'Alejar (rueda abajo)'],
        'modal.zoomReset':      ['원래 크기로', 'Actual size', '元のサイズ', '原始大小', '原始大小', 'Tamaño real'],
        'modal.zoomIn':         ['확대 (휠 위로)', 'Zoom in (scroll up)', '拡大（ホイール上）', '放大（滾輪向上）', '放大（滚轮向上）', 'Acercar (rueda arriba)'],
        'modal.prev':           ['이전 (←)', 'Previous (←)', '前へ (←)', '上一張 (←)', '上一张 (←)', 'Anterior (←)'],
        'modal.prevAria':       ['이전', 'Previous', '前へ', '上一張', '上一张', 'Anterior'],
        'modal.next':           ['다음 (→)', 'Next (→)', '次へ (→)', '下一張 (→)', '下一张 (→)', 'Siguiente (→)'],
        'modal.nextAria':       ['다음', 'Next', '次へ', '下一張', '下一张', 'Siguiente'],
        'modal.imageAlt':       ['확대 이미지', 'Enlarged image', '拡大画像', '放大影像', '放大图像', 'Imagen ampliada'],

        // ---------- Settings modal ----------
        'settings.title':       ['감지 / 분석 설정', 'Detection / analysis settings', '検出 / 分析設定', '偵測 / 分析設定', '检测 / 分析设置', 'Ajustes de detección / análisis'],
        'settings.device':      ['실행 디바이스: {d}', 'Compute device: {d}', '実行デバイス: {d}', '執行裝置：{d}', '运行设备：{d}', 'Dispositivo: {d}'],
        'settings.gSensitivity':['감지 민감도', 'Detection sensitivity', '検出感度', '偵測靈敏度', '检测灵敏度', 'Sensibilidad de detección'],
        'settings.personScore': ['사람 최소 점수', 'Person minimum score', '人の最小スコア', '人員最低分數', '人员最低分数', 'Puntuación mínima de persona'],
        'settings.personScoreDesc': ['이 신뢰도 미만의 사람 감지는 무시됩니다. 높일수록 오탐↓, 놓침↑.', 'Person detections below this confidence are ignored. Higher = fewer false alarms, more misses.', 'この信頼度未満の人検出は無視されます。上げるほど誤検出↓、見逃し↑。', '低於此信賴度的人員偵測會被忽略。調高則誤報↓、漏報↑。', '低于此置信度的人员检测将被忽略。调高则误报↓、漏报↑。', 'Se ignoran las personas por debajo de esta confianza. Más alto = menos falsas alarmas, más omisiones.'],
        'settings.vehicleScore':['차량 최소 점수', 'Vehicle minimum score', '車両の最小スコア', '車輛最低分數', '车辆最低分数', 'Puntuación mínima de vehículo'],
        'settings.vehicleScoreDesc': ['이 신뢰도 미만의 차량 감지는 무시됩니다.', 'Vehicle detections below this confidence are ignored.', 'この信頼度未満の車両検出は無視されます。', '低於此信賴度的車輛偵測會被忽略。', '低于此置信度的车辆检测将被忽略。', 'Se ignoran los vehículos por debajo de esta confianza.'],
        'settings.modelConf':   ['모델 신뢰도 하한', 'Model confidence floor', 'モデル信頼度の下限', '模型信賴度下限', '模型置信度下限', 'Confianza mínima del modelo'],
        'settings.modelConfDesc': ['탐지 모델이 후보를 출력하는 최저 임계값(바닥값). 보통 위 항목으로 조정합니다.', 'Lowest threshold at which the detector outputs candidates. Usually tune the items above instead.', '検出モデルが候補を出力する最低しきい値（下限）。通常は上の項目で調整します。', '偵測模型輸出候選的最低閾值（下限）。通常以上方項目調整。', '检测模型输出候选的最低阈值（下限）。通常通过上方项目调整。', 'Umbral mínimo en que el detector emite candidatos. Normalmente se ajustan los valores de arriba.'],
        'settings.gSampling':   ['샘플링 / 분석', 'Sampling / analysis', 'サンプリング / 分析', '取樣 / 分析', '采样 / 分析', 'Muestreo / análisis'],
        'settings.interval':    ['스크린샷(분석) 간격', 'Snapshot (analysis) interval', 'スクリーンショット（分析）間隔', '截圖（分析）間隔', '截图（分析）间隔', 'Intervalo de captura (análisis)'],
        'settings.intervalDesc':['몇 초마다 한 장씩 캡처해 분석할지 정합니다. 다음 분석부터 기본값으로 적용됩니다.', 'How often (in seconds) to capture and analyze a frame. Becomes the default from the next analysis.', '何秒ごとに1枚キャプチャして分析するかを設定します。次の分析から既定値として適用されます。', '設定每隔幾秒擷取一張並分析。自下次分析起作為預設值。', '设置每隔几秒捕获一张并分析。从下次分析起作为默认值。', 'Cada cuántos segundos se captura y analiza un fotograma. Se aplica desde el próximo análisis.'],
        'settings.confirm':     ['트랙 확정 후에만 알람', 'Alarm only on confirmed tracks', 'トラック確定後のみアラーム', '僅在軌跡確認後警報', '仅在轨迹确认后报警', 'Alarma solo con pistas confirmadas'],
        'settings.confirmDesc': ['여러 프레임 연속 감지된 객체만 이벤트로 인정합니다. 깜빡이는 일시적 오탐 제거에 효과적.', 'Only objects detected over several consecutive frames count as events. Removes flickering false alarms.', '複数フレーム連続で検出された物体のみをイベントとします。一時的な誤検出の除去に有効です。', '僅將連續多幀偵測到的物體視為事件，可有效排除閃爍的暫時誤報。', '仅将连续多帧检测到的物体视为事件，可有效消除闪烁的临时误报。', 'Solo cuentan como eventos los objetos detectados en varios fotogramas seguidos. Elimina falsas alarmas intermitentes.'],
        'settings.gVlm':        ['의미 검증(VLM) / 이벤트', 'Semantic check (VLM) / events', '意味検証（VLM）/ イベント', '語意驗證（VLM）/ 事件', '语义验证（VLM）/ 事件', 'Verificación semántica (VLM) / eventos'],
        'settings.vlm':         ['VLM 의미 검증 사용', 'Use VLM semantic check', 'VLM意味検証を使用', '使用 VLM 語意驗證', '使用 VLM 语义验证', 'Usar verificación VLM'],
        'settings.vlmDesc':     ['감지 박스를 의미 모델로 한 번 더 확인합니다. 끄면 빨라지지만 오탐이 늘 수 있습니다.', 'Re-checks each detection box with a semantic model. Off is faster but may raise false alarms.', '検出ボックスを意味モデルでもう一度確認します。オフにすると速くなりますが誤検出が増える場合があります。', '以語意模型再次確認偵測框。關閉會較快，但誤報可能增加。', '用语义模型再次确认检测框。关闭会更快，但误报可能增加。', 'Revisa cada detección con un modelo semántico. Desactivado es más rápido, pero puede haber más falsas alarmas.'],
        'settings.vlmStrict':   ['VLM 엄격 모드', 'VLM strict mode', 'VLM厳格モード', 'VLM 嚴格模式', 'VLM 严格模式', 'Modo VLM estricto'],
        'settings.vlmStrictDesc': ['바위·그림자 등 오탐 후보(부정 프롬프트) 점수가 더 높으면 탈락시킵니다.', 'Rejects a detection when a false-positive prompt (rock, shadow, etc.) scores higher.', '岩・影などの誤検出候補（ネガティブプロンプト）のスコアが高ければ除外します。', '若岩石、陰影等誤報候選（負向提示）分數較高則予以排除。', '若岩石、阴影等误报候选（负向提示）得分更高则予以剔除。', 'Descarta la detección si un prompt negativo (roca, sombra, etc.) puntúa más alto.'],
        'settings.eventSave':   ['이벤트 자동 저장', 'Auto-save events', 'イベント自動保存', '自動儲存事件', '自动保存事件', 'Guardar eventos automáticamente'],
        'settings.eventSaveDesc': ['사람/차량 감지 시 결과 이미지를 results/events 폴더에 저장합니다.', 'Saves the result image to results/events when a person or vehicle is detected.', '人/車両の検出時に結果画像を results/events フォルダーに保存します。', '偵測到人員/車輛時，將結果影像儲存至 results/events 資料夾。', '检测到人员/车辆时，将结果图像保存到 results/events 文件夹。', 'Guarda la imagen en results/events al detectar una persona o vehículo.'],
        'settings.jpeg':        ['미리보기 이미지 품질', 'Preview image quality', 'プレビュー画像品質', '預覽影像品質', '预览图像质量', 'Calidad de vista previa'],
        'settings.jpegDesc':    ['화면에 표시되는 JPEG 품질(40~100). 낮추면 전송이 가벼워집니다.', 'JPEG quality shown on screen (40–100). Lower is lighter to transfer.', '画面に表示されるJPEG品質（40〜100）。下げると転送が軽くなります。', '畫面顯示的 JPEG 品質（40~100）。調低可減輕傳輸量。', '界面显示的 JPEG 质量（40~100）。调低可减轻传输量。', 'Calidad JPEG en pantalla (40–100). Más baja = transferencia más ligera.'],
        'settings.gCpu':        ['CPU 강제 옵션 (고급)', 'CPU override options (advanced)', 'CPU強制オプション（詳細）', 'CPU 強制選項（進階）', 'CPU 强制选项（高级）', 'Opciones forzadas de CPU (avanzado)'],
        'settings.cpuSahi':     ['CPU에서 SAHI(L2) 강제 사용', 'Force SAHI (L2) on CPU', 'CPUでSAHI（L2）を強制使用', '在 CPU 上強制使用 SAHI（L2）', '在 CPU 上强制使用 SAHI（L2）', 'Forzar SAHI (L2) en CPU'],
        'settings.cpuSahiDesc': ['GPU가 없을 때는 SAHI 타일 분할이 자동으로 꺼집니다. 켜면 작은 객체 탐지가 좋아지지만 매우 느려집니다.', 'Without a GPU, SAHI tiling is turned off automatically. Turning it on improves small-object detection but is very slow.', 'GPUがない場合、SAHIタイル分割は自動でオフになります。オンにすると小さな物体の検出が向上しますが、非常に遅くなります。', '無 GPU 時會自動關閉 SAHI 分塊。開啟可提升小物體偵測，但會非常慢。', '无 GPU 时会自动关闭 SAHI 分块。开启可提升小目标检测，但会非常慢。', 'Sin GPU, el troceado SAHI se desactiva. Activarlo mejora objetos pequeños, pero es muy lento.'],
        'settings.cpuVlm':      ['CPU에서 VLM(L3) 강제 사용', 'Force VLM (L3) on CPU', 'CPUでVLM（L3）を強制使用', '在 CPU 上強制使用 VLM（L3）', '在 CPU 上强制使用 VLM（L3）', 'Forzar VLM (L3) en CPU'],
        'settings.cpuVlmDesc':  ['GPU가 없을 때는 VLM 의미 검증이 자동으로 꺼집니다. 켜면 오탐이 줄지만 프레임당 수 초 이상 느려질 수 있습니다.', 'Without a GPU, VLM verification is turned off automatically. Turning it on cuts false alarms but can add several seconds per frame.', 'GPUがない場合、VLM意味検証は自動でオフになります。オンにすると誤検出は減りますが、1フレームあたり数秒以上遅くなることがあります。', '無 GPU 時會自動關閉 VLM 語意驗證。開啟可減少誤報，但每幀可能慢數秒以上。', '无 GPU 时会自动关闭 VLM 语义验证。开启可减少误报，但每帧可能慢几秒以上。', 'Sin GPU, la verificación VLM se desactiva. Activarla reduce falsas alarmas, pero puede tardar varios segundos por fotograma.'],
        'settings.cpuNote':     ['이 옵션은 실행 디바이스가 CPU일 때만 적용됩니다.', 'These options apply only when running on CPU.', 'このオプションは実行デバイスがCPUの場合のみ適用されます。', '此選項僅在執行裝置為 CPU 時適用。', '此选项仅在运行设备为 CPU 时适用。', 'Estas opciones solo se aplican al ejecutar en CPU.'],
        'settings.cpuNoteCpu':  ['CPU 모드입니다. 켜면 다음 분석부터 해당 레이어가 동작합니다(느려짐 주의).', 'Running on CPU. When on, the layer runs from the next analysis (expect slowdown).', 'CPUモードです。オンにすると次の分析からそのレイヤーが動作します（低速化に注意）。', '目前為 CPU 模式。開啟後自下次分析起啟用該層（請注意速度變慢）。', '当前为 CPU 模式。开启后从下次分析起启用该层（注意变慢）。', 'Ejecutando en CPU. Si se activa, la capa funciona desde el próximo análisis (será más lento).'],
        'settings.cpuNoteGpu':  ['GPU(CUDA) 모드라 모든 레이어가 이미 동작 중입니다. 이 옵션은 CPU에서만 의미가 있습니다.', 'Running on GPU (CUDA), so all layers are already active. These options only matter on CPU.', 'GPU（CUDA）モードのため全レイヤーがすでに動作中です。このオプションはCPUでのみ意味があります。', '目前為 GPU（CUDA）模式，所有層皆已啟用。此選項僅於 CPU 有意義。', '当前为 GPU（CUDA）模式，所有层均已启用。此选项仅在 CPU 上有意义。', 'Ejecutando en GPU (CUDA): todas las capas ya están activas. Estas opciones solo importan en CPU.'],
        'settings.footNote':    ['변경 즉시 실행 중인 분석에도 반영됩니다.', 'Changes also apply immediately to a running analysis.', '変更は実行中の分析にも即時反映されます。', '變更會立即套用至執行中的分析。', '更改会立即应用于正在进行的分析。', 'Los cambios se aplican también al análisis en curso.'],
        'settings.reset':       ['되돌리기', 'Revert', '元に戻す', '還原', '还原', 'Revertir'],
        'settings.save':        ['저장', 'Save', '保存', '儲存', '保存', 'Guardar'],
        'settings.saving':      ['저장 중…', 'Saving…', '保存中…', '儲存中…', '保存中…', 'Guardando…'],
        'settings.saveFail':    ['저장 실패: {msg}', 'Save failed: {msg}', '保存失敗: {msg}', '儲存失敗：{msg}', '保存失败：{msg}', 'Error al guardar: {msg}'],
    };

    function detectInitialLang() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved && saved in LANG_INDEX) return saved;
        } catch (_) { /* storage unavailable */ }
        return 'ko';
    }

    let currentLang = detectInitialLang();

    function t(key, vars) {
        const entry = D[key];
        let s = entry ? (entry[LANG_INDEX[currentLang]] ?? entry[0]) : key;
        if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
        return s;
    }

    // ---- l10n: locale-aware number / percent / date / time formatting ----
    // Every formatter returns a *lazy* value: it formats with the current
    // locale each time it is stringified. A bound element whose vars hold one
    // (bindText(el, key, { n: fmtNumber(3.5, 1) })) therefore re-formats
    // correctly on a language switch without the caller doing anything.
    const LOCALES = {
        ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', 'zh-TW': 'zh-TW', 'zh-CN': 'zh-CN', es: 'es-ES',
    };
    const fmtCache = new Map();

    function getLocale() { return LOCALES[currentLang] || 'ko-KR'; }

    function cached(kind, opts, make) {
        const k = `${kind}|${getLocale()}|${JSON.stringify(opts)}`;
        let f = fmtCache.get(k);
        if (!f) { f = make(getLocale(), opts); fmtCache.set(k, f); }
        return f;
    }
    const numberFormat = (opts) => cached('n', opts, (l, o) => new Intl.NumberFormat(l, o));
    const dateFormat = (opts) => cached('d', opts, (l, o) => new Intl.DateTimeFormat(l, o));

    function lazy(fn) {
        return { toString: fn, valueOf: fn, [Symbol.toPrimitive]: fn };
    }

    function toFiniteNumber(value) {
        const n = Number(value);
        return Number.isFinite(n) ? n : 0;
    }

    /** Fixed-digit number with locale grouping/decimal separators: 1234.5 → "1,234.5" / "1.234,5". */
    function fmtNumber(value, digits = 0) {
        const n = toFiniteNumber(value);
        return lazy(() => numberFormat({ minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n));
    }

    /** `value` is 0–100 (as used throughout the UI): 42 → "42%" / "42 %". */
    function fmtPercent(value, digits = 0) {
        const n = toFiniteNumber(value) / 100;
        return lazy(() => numberFormat({ style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n));
    }

    // Engine timestamps are ISO local time without zone ("2026-12-03T10:24:33"),
    // which Date parses as local time — the same clock the engine used.
    function toDate(input) {
        if (input instanceof Date) return input;
        const d = new Date(String(input || ''));
        return Number.isNaN(d.getTime()) ? null : d;
    }

    // 24-hour clock in every locale: operators asked to keep hh:mm:ss.
    const TIME_OPTS = { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' };

    /** Time of day, e.g. "10:24:33". Falls back to the raw input if it is not a date. */
    function fmtTime(input) {
        const d = toDate(input);
        if (!d) return input ? String(input) : '-';
        return lazy(() => dateFormat(TIME_OPTS).format(d));
    }

    /** Date + time, e.g. "2026. 12. 03. 10:24:33" / "12/03/2026, 10:24:33". */
    function fmtDateTime(input) {
        const d = toDate(input);
        if (!d) return input ? String(input) : '-';
        return lazy(() => dateFormat({ year: 'numeric', month: '2-digit', day: '2-digit', ...TIME_OPTS }).format(d));
    }

    // ---- Bound elements: re-rendered on language switch while untouched ----
    const bound = new Map(); // el -> { text?, html?, attrs: { name: {key, vars, rendered} } }

    function slot(el) {
        let b = bound.get(el);
        if (!b) { b = { attrs: {} }; bound.set(el, b); }
        return b;
    }

    function bindText(el, key, vars) {
        if (!el) return;
        el.textContent = t(key, vars);
        const b = slot(el);
        b.html = null;
        b.text = { key, vars, rendered: el.textContent };
    }

    function bindHtml(el, key, vars) {
        if (!el) return;
        el.innerHTML = t(key, vars);
        const b = slot(el);
        b.text = null;
        b.html = { key, vars, rendered: el.innerHTML };
    }

    function bindAttr(el, attr, key, vars) {
        if (!el) return;
        el.setAttribute(attr, t(key, vars));
        slot(el).attrs[attr] = { key, vars, rendered: el.getAttribute(attr) };
    }

    const ATTR_BINDINGS = [
        ['data-i18n-title', 'title'],
        ['data-i18n-placeholder', 'placeholder'],
        ['data-i18n-alt', 'alt'],
        ['data-i18n-aria-label', 'aria-label'],
    ];

    function bindStatic(root) {
        (root || document).querySelectorAll('[data-i18n]').forEach((el) => bindText(el, el.dataset.i18n));
        (root || document).querySelectorAll('[data-i18n-html]').forEach((el) => bindHtml(el, el.dataset.i18nHtml));
        ATTR_BINDINGS.forEach(([data, attr]) => {
            (root || document).querySelectorAll(`[${data}]`).forEach((el) => bindAttr(el, attr, el.getAttribute(data)));
        });
    }

    function rerenderBound() {
        bound.forEach((b, el) => {
            if (!el.isConnected) { bound.delete(el); return; }
            if (b.text && el.textContent === b.text.rendered) bindText(el, b.text.key, b.text.vars);
            if (b.html && el.innerHTML === b.html.rendered) bindHtml(el, b.html.key, b.html.vars);
            Object.entries(b.attrs).forEach(([attr, a]) => {
                if (el.getAttribute(attr) === a.rendered) bindAttr(el, attr, a.key, a.vars);
            });
        });
    }

    const listeners = [];
    function onLangChange(fn) { listeners.push(fn); }

    function getLang() { return currentLang; }

    function setLang(lang) {
        if (!(lang in LANG_INDEX)) return;
        currentLang = lang;
        try { localStorage.setItem(STORAGE_KEY, lang); } catch (_) { /* ignore */ }
        document.documentElement.lang = lang;
        rerenderBound();
        listeners.forEach((fn) => { try { fn(lang); } catch (err) { console.error(err); } });
    }

    function initI18n() {
        document.documentElement.lang = currentLang;
        bindStatic(document);
        const select = document.getElementById('langSelect');
        if (select) {
            select.innerHTML = LANGS.map((l) => `<option value="${l.code}">${l.label}</option>`).join('');
            select.value = currentLang;
            select.addEventListener('change', () => setLang(select.value));
        }
    }

    Object.assign(window, {
        t, bindText, bindHtml, bindAttr, onLangChange, setLang, getLang, initI18n, I18N_LANGS: LANGS,
        getLocale, lazy, fmtNumber, fmtPercent, fmtTime, fmtDateTime,
    });
})();
