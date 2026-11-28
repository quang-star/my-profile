import type { NodeAttrs, NodeTag } from '@/types/node'

/** A node template without ids; ids are generated fresh on every insertion. */
export interface PresetNode {
  tag: NodeTag
  attrs: NodeAttrs
  contentVi: string
  contentEn: string
  children: PresetNode[]
}

export interface SectionPreset {
  id: string
  /** Key in `nodeIcons` used for the picker thumbnail. */
  icon: string
  titleVi: string
  titleEn: string
  descVi: string
  descEn: string
  build: () => PresetNode
}

type Bi = [vi: string, en: string]

function node(tag: NodeTag, attrs: NodeAttrs, [vi, en]: Bi = ['', ''], children: PresetNode[] = []): PresetNode {
  return { tag, attrs, contentVi: vi, contentEn: en, children }
}

const ZINC = { border: '#e4e4e7', text: '#18181b', muted: '#52525b', soft: '#71717a' }

const section = (attrs: NodeAttrs, children: PresetNode[]) =>
  node('section', { padding: 'none', bgColor: 'transparent', ...attrs }, ['', ''], children)

const heading = (level: 'h1' | 'h2' | 'h3', fontSize: NodeAttrs['fontSize'], text: Bi, extra: NodeAttrs = {}) =>
  node('heading', { level, fontSize, textColor: ZINC.text, ...extra }, text)

const sectionTitle = (text: Bi) => heading('h2', '2xl', text)

const paragraph = (text: Bi, extra: NodeAttrs = {}) =>
  node('text', { fontSize: 'sm', textColor: ZINC.muted, ...extra }, [`<p>${text[0]}</p>`, `<p>${text[1]}</p>`])

const bullets = (items: Bi[]) =>
  node('list', { fontSize: 'sm', textColor: ZINC.muted }, [
    `<ul>${items.map(([vi]) => `<li>${vi}</li>`).join('')}</ul>`,
    `<ul>${items.map(([, en]) => `<li>${en}</li>`).join('')}</ul>`,
  ])

const card = (attrs: NodeAttrs, children: PresetNode[]) =>
  node('card', {
    bgColor: '#ffffff', borderColor: ZINC.border, rounded: '2xl', padding: 'md', gap: 3, ...attrs,
  }, ['', ''], children)

const plainStack = (attrs: NodeAttrs, children: PresetNode[]) =>
  node('card', {
    bgColor: 'transparent', borderColor: 'transparent', rounded: 'none', padding: 'none', ...attrs,
  }, ['', ''], children)

const badge = (text: Bi, tone: 'neutral' | 'blue' = 'neutral', extra: NodeAttrs = {}) =>
  node('badge', tone === 'blue'
    ? { mono: true, bgColor: '#eff6ff', textColor: '#1e40af', borderColor: '#bfdbfe', ...extra }
    : { mono: true, bgColor: '#fafafa', textColor: '#3f3f46', borderColor: ZINC.border, ...extra }, text)

const badgeGroup = (items: PresetNode[]) => node('badge-group', { gap: 2 }, ['', ''], items)

const techBadges = (items: string[]) => badgeGroup(items.map((item) => badge([item, item])))

const button = (text: Bi, href: string, icon: string, kind: 'primary' | 'ghost' = 'primary', newTab = false) =>
  node('link-button', {
    href,
    icon,
    iconSize: 14,
    rounded: 'lg',
    ...(newTab ? { target: '_blank' as const } : {}),
    ...(kind === 'primary'
      ? { bgColor: '#18181b', textColor: '#ffffff' }
      : { bgColor: '#ffffff', textColor: ZINC.text, borderColor: ZINC.border }),
  }, text)

const buttonRow = (buttons: PresetNode[]) =>
  plainStack({ stackDirection: 'row', stackWrap: true, gap: 3 }, buttons)

const grid = (cols: number, children: PresetNode[]) => node('grid', { cols, gap: 4 }, ['', ''], children)

const metric = (value: string, label: Bi) =>
  node('metric', {
    value, valueColor: '#1d4ed8', labelColor: ZINC.soft,
    bgColor: '#ffffff', borderColor: ZINC.border, borderWidth: '1', borderStyle: 'solid',
  }, label)

function experienceCard(role: Bi, org: Bi, items: Bi[]): PresetNode {
  return card({}, [
    plainStack({ stackDirection: 'row', stackJustify: 'space-between', stackWrap: true, gap: 2 }, [
      heading('h3', 'base', role),
      badge(org, 'blue'),
    ]),
    bullets(items),
  ])
}

function projectCard(title: Bi, desc: Bi, tech: string[]): PresetNode {
  return card({}, [
    heading('h3', 'lg', title),
    paragraph(desc),
    techBadges(tech),
    buttonRow([button(['Xem demo', 'View demo'], 'https://example.com', 'external-link', 'primary', true)]),
  ])
}

function skillCard(title: Bi, items: string[]): PresetNode {
  return card({}, [heading('h3', 'base', title), techBadges(items)])
}

export const SECTION_PRESETS: SectionPreset[] = [
  {
    id: 'hero-intro',
    icon: 'user',
    titleVi: 'Giới thiệu & Cá nhân',
    titleEn: 'Intro & Profile',
    descVi: 'Tên, chức danh, giới thiệu ngắn và nút liên hệ.',
    descEn: 'Name, role, short bio and call-to-action buttons.',
    build: () => section({}, [
      card({ padding: 'lg', gap: 4 }, [
        badgeGroup([
          badge(['Sẵn sàng nhận dự án', 'Open to new projects'], 'blue', { dotColor: '#2563eb' }),
          badge(['Hà Nội, Việt Nam', 'Hanoi, Vietnam'], 'neutral', { icon: 'map-pin', iconSize: 12 }),
        ]),
        heading('h1', '4xl', ['Tên của bạn', 'Your Name']),
        heading('h2', 'lg', ['Chức danh · Lĩnh vực chuyên môn', 'Job title · Area of expertise'], { textColor: '#1d4ed8' }),
        paragraph([
          'Viết 2–3 câu giới thiệu về bản thân: bạn làm gì, điểm mạnh nổi bật và loại công việc bạn đang tìm kiếm.',
          'Write 2–3 sentences about yourself: what you do, your key strengths and the kind of work you are looking for.',
        ], { fontSize: 'base' }),
        buttonRow([
          button(['Liên hệ ngay', 'Get in touch'], 'mailto:you@example.com', 'mail'),
          button(['Xem dự án', 'View projects'], '#projects', 'code', 'ghost'),
        ]),
      ]),
    ]),
  },
  {
    id: 'experience',
    icon: 'briefcase',
    titleVi: 'Kinh nghiệm làm việc',
    titleEn: 'Work experience',
    descVi: 'Các vị trí đã làm: chức danh, công ty, thời gian, thành tích.',
    descEn: 'Past roles with company, period and key achievements.',
    build: () => section({ anchor: 'experience', navLabel: 'Kinh nghiệm' }, [
      sectionTitle(['Kinh nghiệm làm việc', 'Work experience']),
      experienceCard(
        ['Chức danh hiện tại', 'Current job title'],
        ['Tên công ty · 2023 — Nay', 'Company name · 2023 — Present'],
        [
          ['Mô tả trách nhiệm chính và phạm vi công việc.', 'Describe your main responsibilities and scope of work.'],
          ['Nêu một thành tựu đo lường được (ví dụ: giảm 30% thời gian tải trang).', 'Add a measurable achievement (e.g. cut page load time by 30%).'],
          ['Công nghệ, công cụ hoặc phương pháp bạn đã áp dụng.', 'Technologies, tools or methods you applied.'],
        ],
      ),
      experienceCard(
        ['Chức danh trước đây', 'Previous job title'],
        ['Công ty trước · 2021 — 2023', 'Previous company · 2021 — 2023'],
        [
          ['Dự án hoặc sản phẩm bạn đã tham gia xây dựng.', 'Projects or products you helped build.'],
          ['Kỹ năng hoặc kết quả bạn muốn nhà tuyển dụng chú ý.', 'Skills or results you want recruiters to notice.'],
        ],
      ),
    ]),
  },
  {
    id: 'projects',
    icon: 'code',
    titleVi: 'Dự án nổi bật',
    titleEn: 'Featured projects',
    descVi: 'Lưới 2 cột thẻ dự án kèm công nghệ và liên kết demo.',
    descEn: '2-column grid of project cards with tech and demo link.',
    build: () => section({ anchor: 'projects', navLabel: 'Dự án' }, [
      sectionTitle(['Dự án nổi bật', 'Featured projects']),
      grid(2, [
        projectCard(
          ['Tên dự án thứ nhất', 'First project name'],
          ['Mô tả ngắn gọn dự án giải quyết vấn đề gì và vai trò của bạn trong đó.', 'A short description of the problem this project solves and your role in it.'],
          ['Vue', 'TypeScript', 'Tailwind CSS'],
        ),
        projectCard(
          ['Tên dự án thứ hai', 'Second project name'],
          ['Nêu kết quả đạt được hoặc số người dùng của dự án.', 'Mention the results achieved or the number of users.'],
          ['Node.js', 'PostgreSQL', 'Docker'],
        ),
      ]),
    ]),
  },
  {
    id: 'skills',
    icon: 'sparkles',
    titleVi: 'Bộ kỹ năng',
    titleEn: 'Skill set',
    descVi: 'Kỹ năng chia theo nhóm, hiển thị dạng nhãn gọn.',
    descEn: 'Skills grouped by category as compact badges.',
    build: () => section({ anchor: 'skills', navLabel: 'Kỹ năng' }, [
      sectionTitle(['Bộ kỹ năng', 'Skill set']),
      grid(2, [
        skillCard(['Frontend', 'Frontend'], ['HTML/CSS', 'JavaScript', 'TypeScript', 'Vue']),
        skillCard(['Backend', 'Backend'], ['Node.js', 'Java', 'REST API', 'PostgreSQL']),
        skillCard(['Công cụ', 'Tools'], ['Git', 'Docker', 'Figma', 'Linux']),
        skillCard(['Kỹ năng mềm', 'Soft skills'], ['Teamwork', 'Communication', 'Time management']),
      ]),
    ]),
  },
  {
    id: 'education',
    icon: 'graduation-cap',
    titleVi: 'Học vấn & Chứng chỉ',
    titleEn: 'Education & Certificates',
    descVi: 'Bằng cấp, trường học, thành tích và chứng chỉ.',
    descEn: 'Degree, institution, honors and certificates.',
    build: () => section({ anchor: 'education', navLabel: 'Học vấn' }, [
      sectionTitle(['Học vấn & Chứng chỉ', 'Education & Certificates']),
      card({ stackDirection: 'row', stackJustify: 'space-between', stackWrap: true, gap: 3 }, [
        plainStack({ gap: 1 }, [
          heading('h3', 'base', ['Tên trường đại học', 'University name']),
          paragraph(['Cử nhân Tên ngành học · 2018 — 2022', 'Bachelor of Your Major · 2018 — 2022'], { fontSize: 'xs' }),
        ]),
        badgeGroup([
          badge(['GPA: 3.5/4.0', 'GPA: 3.5/4.0']),
          badge(['Học bổng khuyến khích', 'Merit scholarship'], 'blue'),
          badge(['Chứng chỉ IELTS 7.0', 'IELTS 7.0 certificate'], 'blue'),
        ]),
      ]),
    ]),
  },
  {
    id: 'metrics',
    icon: 'award',
    titleVi: 'Thành tựu nổi bật',
    titleEn: 'Key achievements',
    descVi: '4 con số ấn tượng: kinh nghiệm, dự án, khách hàng, giải thưởng.',
    descEn: '4 headline numbers: experience, projects, clients, awards.',
    build: () => section({}, [
      grid(4, [
        metric('3+', ['Năm kinh nghiệm', 'Years of experience']),
        metric('20+', ['Dự án hoàn thành', 'Projects completed']),
        metric('15+', ['Khách hàng / Đối tác', 'Clients / Partners']),
        metric('3', ['Giải thưởng', 'Awards']),
      ]),
    ]),
  },
  {
    id: 'contact',
    icon: 'mail',
    titleVi: 'Liên hệ nhanh',
    titleEn: 'Quick contact',
    descVi: 'Thông tin và các nút liên hệ trực tiếp.',
    descEn: 'Direct contact details and quick action links.',
    build: () => section({ anchor: 'contact', navLabel: 'Liên hệ' }, [
      sectionTitle(['Liên hệ', 'Get in touch']),
      card({}, [
        heading('h3', 'base', ['Thông tin liên hệ', 'Contact details']),
        paragraph([
          'Hãy kết nối nếu bạn có dự án, cơ hội hợp tác hoặc chỉ muốn trao đổi thêm.',
          'Reach out if you have a project, a collaboration idea or just want to chat.',
        ]),
        plainStack({ gap: 2, stackDirection: 'row', stackWrap: true }, [
          button(['Email', 'Email'], 'mailto:you@example.com', 'mail', 'ghost'),
          button(['Điện thoại', 'Phone'], 'tel:+84000000000', 'phone', 'ghost'),
          button(['LinkedIn', 'LinkedIn'], 'https://www.linkedin.com/', 'linkedin', 'ghost', true),
        ]),
      ]),
    ]),
  },
]

export function getSectionPreset(id: string): SectionPreset | undefined {
  return SECTION_PRESETS.find((preset) => preset.id === id)
}
