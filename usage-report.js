const USAGE_STATS_KEY = "amory-dsa-usage-v1";
const usageVisitCount = document.querySelector("#usage-visit-count");
const usageActiveTime = document.querySelector("#usage-active-time");
const usageActiveSessions = document.querySelector("#usage-active-sessions");
const usageReportStatus = document.querySelector("#usage-report-status");
const usageExportButton = document.querySelector("#usage-export-csv");
const usageExportStatus = document.querySelector("#usage-export-status");
const usageSessionList = document.querySelector("#usage-session-list");
const usageSessionEmpty = document.querySelector("#usage-session-empty");
const ACTIVE_SESSION_WINDOW_MS = 30000;
const VISIBLE_SESSION_LIMIT = 100;
let usageStats = null;

function formatUsageDuration(milliseconds) {
    const totalSeconds = Math.floor(milliseconds / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (hours) return `${hours} giờ ${minutes} phút`;
    if (minutes) return `${minutes} phút ${seconds} giây`;
    return `${seconds} giây`;
}

function loadUsageStats() {
    const stored = window.localStorage.getItem(USAGE_STATS_KEY);
    if (!stored) return { totalVisits: 0, totalActiveMs: 0, sessions: [], historyTruncated: false };

    const parsed = JSON.parse(stored);
    if (
        !parsed ||
        !Number.isSafeInteger(parsed.totalVisits) ||
        parsed.totalVisits < 0 ||
        !Number.isFinite(parsed.totalActiveMs) ||
        parsed.totalActiveMs < 0 ||
        !Array.isArray(parsed.sessions) ||
        parsed.totalVisits < parsed.sessions.length ||
        typeof parsed.historyTruncated !== "boolean"
    ) {
        throw new Error("Dữ liệu thống kê không đúng định dạng.");
    }
    const sessionsAreValid = parsed.sessions.every((session) =>
        session &&
        typeof session.id === "string" &&
        Number.isSafeInteger(session.startedAt) &&
        Number.isSafeInteger(session.lastActiveAt) &&
        Number.isFinite(session.durationMs) &&
        session.durationMs >= 0 &&
        (session.isVisible === undefined || typeof session.isVisible === "boolean")
    );
    if (!sessionsAreValid) throw new Error("Lịch sử phiên không đúng định dạng.");
    parsed.sessions.forEach((session) => {
        if (session.isVisible === undefined) session.isVisible = false;
    });
    return parsed;
}

function isUsageSessionActive(session, now) {
    return session.isVisible === true && now >= session.lastActiveAt && now - session.lastActiveAt <= ACTIVE_SESSION_WINDOW_MS;
}

function renderUsageStats() {
    const now = Date.now();
    const activeSessions = usageStats.sessions.filter((session) => isUsageSessionActive(session, now));
    const liveTimeMs = activeSessions.reduce((total, session) => total + now - session.lastActiveAt, 0);
    const recentSessions = usageStats.sessions.slice(-VISIBLE_SESSION_LIMIT).reverse();

    usageVisitCount.textContent = usageStats.totalVisits.toLocaleString("vi-VN");
    usageActiveTime.textContent = formatUsageDuration(usageStats.totalActiveMs + liveTimeMs);
    usageActiveSessions.textContent = activeSessions.length.toLocaleString("vi-VN");
    usageReportStatus.textContent = usageStats.historyTruncated
        ? "Tổng lượt và thời gian được giữ đầy đủ; bảng hiển thị tối đa 100 phiên gần nhất."
        : "Số liệu chỉ thuộc trình duyệt này, không phải tổng của mọi khách truy cập website.";
    usageSessionList.replaceChildren();
    recentSessions.forEach((session, index) => {
        const isActive = isUsageSessionActive(session, now);
        const row = document.createElement("tr");
        const number = document.createElement("td");
        const startedAt = document.createElement("td");
        const status = document.createElement("td");
        const duration = document.createElement("td");
        number.textContent = String(index + 1);
        startedAt.textContent = new Date(session.startedAt).toLocaleString("vi-VN");
        status.textContent = isActive ? "Đang hoạt động" : "Không hoạt động";
        status.className = `usage-session-state ${isActive ? "is-active" : "is-idle"}`;
        duration.textContent = formatUsageDuration(session.durationMs + (isActive ? now - session.lastActiveAt : 0));
        row.append(number, startedAt, status, duration);
        usageSessionList.append(row);
    });
    usageSessionEmpty.hidden = recentSessions.length > 0;
}

function exportUsageStats() {
    try {
        const escapeCsv = (value) => `"${String(value).replace(/"/g, '""')}"`;
        const now = Date.now();
        const liveTimeMs = usageStats.sessions.reduce((total, session) =>
            total + (isUsageSessionActive(session, now) ? now - session.lastActiveAt : 0), 0);
        const rows = [
            ["loai", "so_luot_truy_cap", "bat_dau_utc", "trang_thai", "thoi_gian_su_dung_giay"],
            ["tong", usageStats.totalVisits, "", "", ((usageStats.totalActiveMs + liveTimeMs) / 1000).toFixed(1)],
            ...usageStats.sessions.map((session) => [
                "phien",
                "",
                new Date(session.startedAt).toISOString(),
                isUsageSessionActive(session, now) ? "dang_hoat_dong" : "khong_hoat_dong",
                ((session.durationMs + (isUsageSessionActive(session, now) ? now - session.lastActiveAt : 0)) / 1000).toFixed(1)
            ])
        ];
        const csv = `\uFEFF${rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n")}`;
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `thong-ke-truy-cap-${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        usageExportStatus.textContent = usageStats.historyTruncated
            ? "Đã tải CSV; chi tiết tối đa 5.000 lượt gần nhất, tổng lượt vẫn đầy đủ."
            : "Đã tải báo cáo CSV.";
    } catch (error) {
        usageExportStatus.textContent = "Không thể tạo báo cáo CSV trong trình duyệt này.";
        usageExportStatus.classList.add("is-warning");
    }
}

try {
    usageStats = loadUsageStats();
    renderUsageStats();
    usageExportButton.addEventListener("click", exportUsageStats);
    window.setInterval(renderUsageStats, 1000);
    window.addEventListener("storage", (event) => {
        if (event.key !== USAGE_STATS_KEY) return;
        try {
            usageStats = loadUsageStats();
            renderUsageStats();
        } catch (error) {
            usageReportStatus.textContent = "Không đọc được dữ liệu thống kê đã lưu.";
            usageReportStatus.classList.add("is-warning");
            usageExportButton.disabled = true;
        }
    });
} catch (error) {
    usageReportStatus.textContent = "Không đọc được số liệu. Hãy kiểm tra quyền lưu trữ của trình duyệt.";
    usageReportStatus.classList.add("is-warning");
    usageExportButton.disabled = true;
}
