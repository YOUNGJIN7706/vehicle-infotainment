export const DEFAULT_PROFILE = Object.freeze({ uid: "ssafy", nickname: "SSAFY", role: "default", email: "", photoURL: "", wallpaperURL: "" });
export function canUseChat(profile) { return Boolean(profile?.uid && ["user", "admin"].includes(profile.role)); }
export function normalizeEmail(value) { return String(value || "").trim().toLowerCase(); }
export function validateSignup({ nickname, email, password, confirmation }) {
    if (!nickname?.trim() || nickname.trim().length > 24) throw new Error("닉네임은 1~24자로 입력해 주세요.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email))) throw new Error("올바른 이메일 주소를 입력해 주세요.");
    if (typeof password !== "string" || password.length < 8) throw new Error("비밀번호는 8자 이상 입력해 주세요.");
    if (password !== confirmation) throw new Error("비밀번호 확인이 일치하지 않습니다.");
}
export function validateImage(file) {
    if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("JPG, PNG, WebP 이미지를 선택해 주세요.");
    if (!file.size || file.size > 5 * 1024 * 1024) throw new Error("이미지 크기는 5MB 이하여야 합니다.");
}
