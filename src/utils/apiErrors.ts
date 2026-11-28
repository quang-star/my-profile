export function formatApiError(
  err: unknown,
  isVi: boolean,
  fallbackVi: string,
  fallbackEn: string,
): string {
  const raw = err instanceof Error ? err.message.trim() : ''
  if (!raw) return isVi ? fallbackVi : fallbackEn
  if (!isVi) return raw

  const lower = raw.toLowerCase()
  if (lower.includes('invalid username or password')) {
    return 'Tên đăng nhập, email hoặc mật khẩu không đúng.'
  }
  if (lower.includes('account uses google sign-in')) {
    return 'Tài khoản này đăng nhập bằng Google. Vui lòng tiếp tục với Google.'
  }
  if (lower.includes('account is banned')) {
    return 'Tài khoản của bạn đã bị khóa bởi quản trị viên.'
  }
  if (lower.includes('username already exists')) {
    return 'Username này đã có người sử dụng.'
  }
  if (lower.includes('email already exists')) {
    return 'Email này đã được đăng ký.'
  }
  if (lower.includes('this username is reserved')) {
    return 'Username này thuộc hệ thống, vui lòng chọn tên khác.'
  }
  if (lower.includes('this slug is reserved')) {
    return 'Slug "edit" thuộc đường dẫn hệ thống, vui lòng chọn slug khác.'
  }
  if (lower.includes('slug already exists')) {
    return 'Slug này đã tồn tại trên tài khoản của bạn.'
  }
  if (lower.includes('page limit reached')) {
    return 'Bạn đã dùng hết số lượng trang tối đa cho phép.'
  }
  if (lower.includes('storage quota exceeded')) {
    return 'Dung lượng lưu trữ đã đạt giới hạn. Hãy xóa bớt tệp cũ trong Kho tệp.'
  }
  if (lower.includes('current password is incorrect')) {
    return 'Mật khẩu hiện tại không chính xác.'
  }
  if (lower.includes('reset link is invalid or has expired')) {
    return 'Link đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.'
  }
  if (lower.includes('svg files are not allowed')) {
    return 'Không hỗ trợ tệp SVG vì lý do bảo mật.'
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'Không thể kết nối tới máy chủ. Vui lòng thử lại.'
  }
  return raw
}
