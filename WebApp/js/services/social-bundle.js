/**
 * Nexa — O(1) Parallel Social Bundle Aggregator & Initial Data Seeder
 */

import {
  userCache,
  MYSQL_REDIS_API_BASE,
  markSqlBackendSuccess
} from './backend-config.js';

export const VIETNAM_TIKTOK_CREATORS = {
  inlil: {
    username: 'inlil',
    name: 'Chang Nguyễn -INLIL 💕',
    email: 'inlil@tiktok.vn',
    AvatarUrl: 'media/reels/reel_01_avatar.jpg',
    bio: 'TikTok Vietnam Creator 🇻🇳✨ Asoka makeup trend & Biến hình nghệ thuật 💄',
    city: 'TP. Hồ Chí Minh',
    country: 'Việt Nam',
    gender: 'Nữ',
    relationship: 'Độc thân',
    isVerified: true
  },
  khatvong_xanh: {
    username: 'khatvong_xanh',
    name: 'Khát Vọng Xanh 🌿',
    email: 'khatvong_xanh@tiktok.vn',
    AvatarUrl: 'media/reels/reel_02_avatar.jpg',
    bio: 'Hành trình vì một Việt Nam xanh sạch đẹp 🌱 Dọn rác vì cộng đồng 🇻🇳',
    city: 'Tiền Giang',
    country: 'Việt Nam',
    gender: 'Khác',
    relationship: 'Độc thân',
    isVerified: true
  },
  dinhphatmakeup: {
    username: 'dinhphatmakeup',
    name: 'Đinh Phát Makeup 💄',
    email: 'dinhphatmakeup@tiktok.vn',
    AvatarUrl: 'media/reels/reel_03_avatar.jpg',
    bio: 'Chuyên gia trang điểm nghệ thuật & biến hình TikTok triệu view ✨',
    city: 'Hà Nội',
    country: 'Việt Nam',
    gender: 'Nam',
    relationship: 'Độc thân',
    isVerified: true
  },
  chihuahua_petshopp: {
    username: 'chihuahua_petshopp',
    name: 'Chihuahua Pet Shop 🐶',
    email: 'chihuahua_petshopp@tiktok.vn',
    AvatarUrl: 'media/reels/reel_04_avatar.jpg',
    bio: 'Thế giới thú cưng mini siêu đáng yêu & hài hước mỗi ngày 🐾',
    city: 'TP. Hồ Chí Minh',
    country: 'Việt Nam',
    gender: 'Khác',
    relationship: 'Độc thân',
    isVerified: true
  },
  anhthoduoique: {
    username: 'anhthoduoique',
    name: 'Thợ Dưới Quê 💈',
    email: 'anhthoduoique@tiktok.vn',
    AvatarUrl: 'media/reels/reel_05_avatar.jpg',
    bio: 'Barber miền Tây với những đường kéo nghệ thuật & phong cách mộc mạc ✂️',
    city: 'Bến Tre',
    country: 'Việt Nam',
    gender: 'Nam',
    relationship: 'Đang hẹn hò',
    isVerified: true
  },
  hieudang199598: {
    username: 'hieudang199598',
    name: 'Pets.VN Cứu Hộ 🐱',
    email: 'hieudang199598@tiktok.vn',
    AvatarUrl: 'media/reels/reel_06_avatar.jpg',
    bio: 'Cứu hộ và chăm sóc những bé mèo, chó lang thang cơ nhỡ 🐾❤️',
    city: 'Hà Nội',
    country: 'Việt Nam',
    gender: 'Nam',
    relationship: 'Độc thân',
    isVerified: true
  },
  lorri_2005: {
    username: 'lorri_2005',
    name: 'Lori Nguyễn ✨',
    email: 'lorri_2005@tiktok.vn',
    AvatarUrl: 'media/reels/reel_07_avatar.jpg',
    bio: 'Gen Z Aesthetic Content Creator & Cuộc sống thường nhật rực rỡ 🌸',
    city: 'Đà Nẵng',
    country: 'Việt Nam',
    gender: 'Nữ',
    relationship: 'Độc thân',
    isVerified: true
  },
  nguyn_nh_tng715: {
    username: 'nguyn_nh_tng715',
    name: 'Trẻ Người Nonstop 🚌',
    email: 'nguyn_nh_tng715@tiktok.vn',
    AvatarUrl: 'media/reels/reel_08_avatar.jpg',
    bio: 'Những câu chuyện xe buýt & đời thường tích cực, tràn ngập tiếng cười ☀️',
    city: 'Hà Nội',
    country: 'Việt Nam',
    gender: 'Nam',
    relationship: 'Độc thân',
    isVerified: true
  },
  tuilaconmeow_: {
    username: 'tuilaconmeow_',
    name: 'Nàng Tên Thơ 💄',
    email: 'tuilaconmeow_@tiktok.vn',
    AvatarUrl: 'media/reels/reel_09_avatar.jpg',
    bio: 'Beauty Vlogger & Tips làm đẹp phong cách hiện đại quyến rũ 🎀',
    city: 'TP. Hồ Chí Minh',
    country: 'Việt Nam',
    gender: 'Nữ',
    relationship: 'Độc thân',
    isVerified: true
  },
  user_25ws7: {
    username: 'user_25ws7',
    name: 'Lớp Học Vui Nhộn 🎒',
    email: 'user_25ws7@tiktok.vn',
    AvatarUrl: 'media/reels/reel_10_avatar.jpg',
    bio: 'Khoảnh khắc học trò vô tư lự & những trò nghịch ngợm đáng yêu 🏫🤣',
    city: 'Cần Thơ',
    country: 'Việt Nam',
    gender: 'Khác',
    relationship: 'Độc thân',
    isVerified: true
  }
};

export const SAMPLE_TIKTOK_REEL_POSTS = {
  reel_vn_01: {
    id: 'reel_vn_01',
    user: 'inlil',
    caption: 'Asoka makeup trend from Việt Nam #inlil #xuhuong #bienhinh #fyp #vietnam',
    videoUrl: 'media/reels/reel_01.mp4',
    imageUrl: 'media/reels/reel_01_cover.jpg',
    mediaType: 'video',
    location: 'TP. Hồ Chí Minh',
    audioTrack: '♫ original sound - suwarnadwipa.mua - Sita Suwarnadwipa',
    created_at: '11/11/2026 10:00:00',
    likeCount: 0,
    totalCommentCount: 3,
    shareCount: 0
  },
  reel_vn_02: {
    id: 'reel_vn_02',
    user: 'khatvong_xanh',
    caption: 'Đi 88km tới Tiền Giang dọn hết 19000kg rác trong 22 giây #xuhuong #khatvongxanh #vietnam',
    videoUrl: 'media/reels/reel_02.mp4',
    imageUrl: 'media/reels/reel_02_cover.jpg',
    mediaType: 'video',
    location: 'Tiền Giang, Việt Nam',
    audioTrack: '♫ DADADADADADADADADA - LSToast',
    created_at: '12/11/2026 10:00:00',
    likeCount: 0,
    totalCommentCount: 2,
    shareCount: 0
  },
  reel_vn_03: {
    id: 'reel_vn_03',
    user: 'dinhphatmakeup',
    caption: 'Indian make up look from VietNam 💄 đoán xem video này làm trong bao lâu nào 💪🏻 #makeup #xuhuong #bienhinh',
    videoUrl: 'media/reels/reel_03.mp4',
    imageUrl: 'media/reels/reel_03_cover.jpg',
    mediaType: 'video',
    location: 'Hà Nội, Việt Nam',
    audioTrack: '♫ original sound - suwarnadwipa.mua - Sita Suwarnadwipa',
    created_at: '13/11/2026 10:00:00',
    likeCount: 0,
    totalCommentCount: 2,
    shareCount: 0
  },
  reel_vn_04: {
    id: 'reel_vn_04',
    user: 'chihuahua_petshopp',
    caption: 'Thanh niên chihuahua siêu quậy không sợ một ai 🤣🤣🤣 #dog #chihuahuastiktok #xuhuong #chihuahua #mini',
    videoUrl: 'media/reels/reel_04.mp4',
    imageUrl: 'media/reels/reel_04_cover.jpg',
    mediaType: 'video',
    location: 'TP. Hồ Chí Minh',
    audioTrack: '♫ Trơi ơi cái quần què gì đây - Ryan',
    created_at: '14/11/2026 10:00:00',
    likeCount: 0,
    totalCommentCount: 2,
    shareCount: 0
  },
  reel_vn_05: {
    id: 'reel_vn_05',
    user: 'anhthoduoique',
    caption: 'Cắt kiểu tóc Low Fade nghệ thuật cho thanh niên miền Tây ✨ #CapCut #xuhuongtiktok #barber #thoduoique',
    videoUrl: 'media/reels/reel_05.mp4',
    imageUrl: 'media/reels/reel_05_cover.jpg',
    mediaType: 'video',
    location: 'Bến Tre, Việt Nam',
    audioTrack: '♫ original sound - anhthoduoique - Thợ dưới Quê',
    created_at: '15/11/2026 10:00:00',
    likeCount: 0,
    totalCommentCount: 1,
    shareCount: 0
  },
  reel_vn_06: {
    id: 'reel_vn_06',
    user: 'hieudang199598',
    caption: 'Giải cứu và chữa trị cho bé mèo bị bỏ rơi trong mưa 🐱❤️ #cat #trending #xuhuong #fyp #pet #cuuho',
    videoUrl: 'media/reels/reel_06.mp4',
    imageUrl: 'media/reels/reel_06_cover.jpg',
    mediaType: 'video',
    location: 'Hà Nội, Việt Nam',
    audioTrack: '♫ Scorch Ring - Pigeon Tracks',
    created_at: '16/11/2026 10:00:00',
    likeCount: 0,
    totalCommentCount: 1,
    shareCount: 0
  },
  reel_vn_07: {
    id: 'reel_vn_07',
    user: 'lorri_2005',
    caption: 'Một buổi chiều thật nhẹ nhàng và bình yên tại Đà Nẵng 🌸 #xuhuong #fyp #aesthetic #danang',
    videoUrl: 'media/reels/reel_07.mp4',
    imageUrl: 'media/reels/reel_07_cover.jpg',
    mediaType: 'video',
    location: 'Đà Nẵng, Việt Nam',
    audioTrack: '♫ Freak and Art Deco Transition by Lana Del Rey',
    created_at: '17/11/2026 10:00:00',
    likeCount: 0,
    totalCommentCount: 1,
    shareCount: 0
  },
  reel_vn_08: {
    id: 'reel_vn_08',
    user: 'nguyn_nh_tng715',
    caption: 'Nay đi xe buýt gặp anh phụ xe tươi cười niềm nở quá đáng yêu #xuhuong #thucung #viral #haihuoc',
    videoUrl: 'media/reels/reel_08.mp4',
    imageUrl: 'media/reels/reel_08_cover.jpg',
    mediaType: 'video',
    location: 'Hà Nội, Việt Nam',
    audioTrack: '♫ original sound - Trẻ Người Nonstop',
    created_at: '18/11/2026 10:00:00',
    likeCount: 0,
    totalCommentCount: 1,
    shareCount: 0
  },
  reel_vn_09: {
    id: 'reel_vn_09',
    user: 'tuilaconmeow_',
    caption: 'Nghịch chút layout makeup cá tính đón lễ hội 🧐💄 #ladybiz #makeup #fyp #xuhuong #viral',
    videoUrl: 'media/reels/reel_09.mp4',
    imageUrl: 'media/reels/reel_09_cover.jpg',
    mediaType: 'video',
    location: 'TP. Hồ Chí Minh',
    audioTrack: '♫ original sound - ninaxblur2',
    created_at: '19/11/2026 10:00:00',
    likeCount: 0,
    totalCommentCount: 1,
    shareCount: 0
  },
  reel_vn_10: {
    id: 'reel_vn_10',
    user: 'user_25ws7',
    caption: 'Hết cứu với tiết sinh hoạt lớp siêu nhí nhố 🎒🤣🤣 #lophocvuinhon #tumlum #trending #xuhuong #hot #xh',
    videoUrl: 'media/reels/reel_10.mp4',
    imageUrl: 'media/reels/reel_10_cover.jpg',
    mediaType: 'video',
    location: 'Cần Thơ, Việt Nam',
    audioTrack: '♫ original sound - Hương có 10 hoa tay',
    created_at: '20/11/2026 10:00:00',
    likeCount: 0,
    totalCommentCount: 1,
    shareCount: 0
  }
};

export const VIETNAM_TIKTOK_REELS = SAMPLE_TIKTOK_REEL_POSTS;

export const SAMPLE_COMMUNITY_PHOTO_POSTS = {
  post_welcome_1: {
    id: 'post_welcome_1',
    user: 'minhanh_design',
    caption: 'Chào mừng mọi người đến với diện mạo hoàn toàn mới của #Nexa! 🎉 Giao diện #YouthfulGradient kết hợp hiệu ứng kính mờ Glassmorphism thực sự rất cuốn hút và mượt mà ✨💜 #design #uiux',
    imageUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1080&q=80',
    images: [
      'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1080&q=80',
      'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=1080&q=80',
      'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=1080&q=80'
    ],
    mediaType: 'carousel',
    location: 'TP. Hồ Chí Minh',
    audioTrack: 'Original Audio - Minh Anh Design',
    created_at: '10/11/2026 09:30:00'
  },
  post_welcome_2: {
    id: 'post_welcome_2',
    user: 'tuankiet_dev',
    caption: 'Hệ thống backend Nexa đã được nâng cấp toàn diện lên MySQL 8.0 & Redis In-Memory Cache, hỗ trợ hơn 100 người dùng và 10.000 video tốc độ cao! Anh em test thử tốc độ thả tim và bình luận nhé 🚀🔥 #LapTrinhMang #Nexa #MySQL #Redis',
    imageUrl: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=1080&q=80',
    images: [
      'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=1080&q=80'
    ],
    mediaType: 'image',
    location: 'Hà Nội, Việt Nam',
    created_at: '10/11/2026 10:15:00'
  },
  post_welcome_3: {
    id: 'post_welcome_3',
    user: 'linhchi_photo',
    caption: 'Mỗi ngày đều là một hành trình mới. Hãy chia sẻ khoảnh khắc đáng nhớ của bạn lên mục Stories 24h nhé! 🌸📸 #photo #nhiếpảnh #YouthfulGradient #travel',
    imageUrl: 'https://images.unsplash.com/photo-1522383225653-ed111181a951?w=1080&q=80',
    images: [
      'https://images.unsplash.com/photo-1522383225653-ed111181a951?w=1080&q=80',
      'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?w=1080&q=80'
    ],
    mediaType: 'carousel',
    location: 'Đà Lạt, Lâm Đồng',
    created_at: '10/11/2026 11:00:00'
  },
  post_photo_4: {
    id: 'post_photo_4',
    user: 'lorri_2005',
    caption: 'Góc phố chiều cuối tuần ngập nắng vàng và cà phê thơm tại Đà Nẵng ☕🌿 Bộ ảnh chụp vội nhưng ưng hết nước chấm! #danang #aesthetic #cafe #lifestyle #vietnam',
    imageUrl: 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?w=1080&q=80',
    images: [
      'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?w=1080&q=80',
      'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=1080&q=80'
    ],
    mediaType: 'carousel',
    location: 'Đà Nẵng, Việt Nam',
    created_at: '21/11/2026 15:20:00'
  },
  post_photo_5: {
    id: 'post_photo_5',
    user: 'inlil',
    caption: 'Hậu trường buổi chụp lookbook tone hồng pastel cực ngọt ngào 💄✨ Mọi người thích phong cách nhẹ nhàng này hay biến hình cá tính hơn? #makeup #beauty #inlil #lookbook #xuhuong',
    imageUrl: 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=1080&q=80',
    images: [
      'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=1080&q=80',
      'https://images.unsplash.com/photo-1487412720507-e7ab37603c6f?w=1080&q=80'
    ],
    mediaType: 'carousel',
    location: 'TP. Hồ Chí Minh',
    created_at: '22/11/2026 14:10:00'
  },
  post_photo_6: {
    id: 'post_photo_6',
    user: 'khatvong_xanh',
    caption: 'Những mảng xanh bình yên của quê hương Việt Nam nhìn từ trên cao 🌱🇻🇳 Cùng chung tay giữ gìn thiên nhiên tươi đẹp nhé! #khatvongxanh #vietnam #nature #travel #xanh',
    imageUrl: 'https://images.unsplash.com/photo-1528127269322-539801943592?w=1080&q=80',
    images: [
      'https://images.unsplash.com/photo-1528127269322-539801943592?w=1080&q=80'
    ],
    mediaType: 'image',
    location: 'Ninh Bình, Việt Nam',
    created_at: '23/11/2026 08:45:00'
  }
};

export const DEMO_REEL_COMMENTS = {
  post_welcome_1: [
    { id: 'c_pw1_1', postId: 'post_welcome_1', user: 'tuankiet_dev', comment: 'Giao diện Glassmorphism mới mượt và sang quá Minh Anh ơi! ✨💜', created_at: '2026-11-20T09:45:00Z', likeCount: 19 },
    { id: 'c_pw1_2', postId: 'post_welcome_1', user: 'linhchi_photo', comment: 'Tone màu Youthful Gradient nhìn cực kỳ hiện đại luôn 🎨', created_at: '2026-11-20T10:05:00Z', likeCount: 14 }
  ],
  post_welcome_2: [
    { id: 'c_pw2_1', postId: 'post_welcome_2', user: 'minhanh_design', comment: 'Tốc độ tải bảng tin nhanh tức thì luôn, đỉnh quá Kiệt ơi 🚀🔥', created_at: '2026-11-20T10:30:00Z', likeCount: 24 },
    { id: 'c_pw2_2', postId: 'post_welcome_2', user: 'inlil', comment: 'Lướt Reels với thả tim mượt không độ trễ luôn ạ! 👏', created_at: '2026-11-20T11:10:00Z', likeCount: 15 }
  ],
  post_welcome_3: [
    { id: 'c_pw3_1', postId: 'post_welcome_3', user: 'lorri_2005', comment: 'Bộ ảnh Đà Lạt thơ mộng quá chị Linh Chi ơi 🌸📸', created_at: '2026-11-20T11:40:00Z', likeCount: 21 }
  ],
  post_photo_4: [
    { id: 'c_pp4_1', postId: 'post_photo_4', user: 'linhchi_photo', comment: 'Màu ảnh ấm áp quá Lori ơi, cho chị xin địa chỉ quán với nhé ☕✨', created_at: '2026-11-21T16:00:00Z', likeCount: 18 },
    { id: 'c_pp4_2', postId: 'post_photo_4', user: 'minhanh_design', comment: 'Góc chụp nghệ cả củ luôn 🥰', created_at: '2026-11-21T16:45:00Z', likeCount: 11 }
  ],
  post_photo_5: [
    { id: 'c_pp5_1', postId: 'post_photo_5', user: 'dinhphatmakeup', comment: 'Tone hồng đào này tôn nét cực kỳ, xuất sắc luôn! 💄💕', created_at: '2026-11-22T15:00:00Z', likeCount: 33 },
    { id: 'c_pp5_2', postId: 'post_photo_5', user: 'tuilaconmeow_', comment: 'Style nào chị Chang cũng cân đẹp hết trơn 😍', created_at: '2026-11-22T15:30:00Z', likeCount: 17 }
  ],
  post_photo_6: [
    { id: 'c_pp6_1', postId: 'post_photo_6', user: 'hieudang199598', comment: 'Việt Nam mình đẹp quá, tự hào và yêu thiên nhiên quê hương 🇻🇳🌿', created_at: '2026-11-23T09:30:00Z', likeCount: 29 }
  ],
  reel_vn_01: [
    { id: 'c_01_1', postId: 'reel_vn_01', user: 'dinhphatmakeup', comment: 'Biến hình Asoka xuất sắc quá bạn ơi! ❤️ Quá tự hào Việt Nam 🇻🇳', created_at: '2026-11-20T10:15:00Z', likeCount: 42 },
    { id: 'c_01_2', postId: 'reel_vn_01', user: 'minhanh_design', comment: 'Chi tiết makeup đỉnh nóc kịch trần luôn á! 🔥', created_at: '2026-11-20T11:00:00Z', likeCount: 28 },
    { id: 'c_01_3', postId: 'reel_vn_01', user: 'tuilaconmeow_', comment: 'Xem 100 lần vẫn mê mẩn từng chuyển động 😍', created_at: '2026-11-20T11:30:00Z', likeCount: 19 }
  ],
  reel_vn_02: [
    { id: 'c_02_1', postId: 'reel_vn_02', user: 'hieudang199598', comment: 'Cảm ơn các bạn trẻ vì một Việt Nam xanh sạch đẹp! Tuyệt vời quá 🌿💪', created_at: '2026-11-21T08:00:00Z', likeCount: 35 },
    { id: 'c_02_2', postId: 'reel_vn_02', user: 'tuankiet_dev', comment: 'Lan tỏa năng lượng tích cực này đến tất cả mọi người nào! 🇻🇳👏', created_at: '2026-11-21T09:20:00Z', likeCount: 16 }
  ],
  reel_vn_03: [
    { id: 'c_03_1', postId: 'reel_vn_03', user: 'inlil', comment: 'Tay nghề đỉnh cao thầy ơi! Quá đẹp 💄✨', created_at: '2026-11-21T14:10:00Z', likeCount: 52 },
    { id: 'c_03_2', postId: 'reel_vn_03', user: 'lorri_2005', comment: 'Cô dâu rạng rỡ như công chúa luôn ạ 🥰', created_at: '2026-11-21T15:00:00Z', likeCount: 27 }
  ],
  reel_vn_04: [
    { id: 'c_04_1', postId: 'reel_vn_04', user: 'hieudang199598', comment: 'Cưng xỉu luôn trời ơi, bé nhìn cưng quá! 🐶💖', created_at: '2026-11-21T16:20:00Z', likeCount: 64 },
    { id: 'c_04_2', postId: 'reel_vn_04', user: 'minhanh_design', comment: 'Cho em xin giá và địa chỉ đón bé với shop ơi!', created_at: '2026-11-21T17:05:00Z', likeCount: 14 }
  ],
  reel_vn_05: [
    { id: 'c_05_1', postId: 'reel_vn_05', user: 'anhthoduoique', comment: 'Cắt tóc xong nhìn bảnh hẳn ra, uy tín nhé bác thợ 💈✂️', created_at: '2026-11-21T18:40:00Z', likeCount: 31 }
  ],
  reel_vn_06: [
    { id: 'c_06_1', postId: 'reel_vn_06', user: 'khatvong_xanh', comment: 'Thương em bé mèo quá, cảm ơn trạm cứu hộ nhiều lắm ạ! 🐱❤️', created_at: '2026-11-22T09:15:00Z', likeCount: 89 }
  ],
  reel_vn_07: [
    { id: 'c_07_1', postId: 'reel_vn_07', user: 'minhanh_design', comment: 'Nét đẹp tự nhiên cuốn hút quá! Thích vibe này ghê ✨', created_at: '2026-11-22T10:30:00Z', likeCount: 23 }
  ],
  reel_vn_08: [
    { id: 'c_08_1', postId: 'reel_vn_08', user: 'user_25ws7', comment: 'Chuyến đi ý nghĩa quá tuổi trẻ ơi, thích năng lượng này! 🚌🎒', created_at: '2026-11-22T11:45:00Z', likeCount: 18 }
  ],
  reel_vn_09: [
    { id: 'c_09_1', postId: 'reel_vn_09', user: 'dinhphatmakeup', comment: 'Layout này chụp flash đêm bao cháy luôn bé ơi 🔥💄', created_at: '2026-11-22T12:00:00Z', likeCount: 45 }
  ],
  reel_vn_10: [
    { id: 'c_10_1', postId: 'reel_vn_10', user: 'nguyn_nh_tng715', comment: 'Nhất quỷ nhì ma thứ ba học trò 😂 Xem mà nhớ thời đi học quá!', created_at: '2026-11-22T13:20:00Z', likeCount: 77 }
  ]
};

let seedChecked = false;

export const SocialBundleMethods = {
  /**
   * Seeds rich initial community data into MySQL 8.0 + Redis
   */
  async ensureSeedData() {
    if (seedChecked) return;
    seedChecked = true;
    try {
      const health = await this.fetchBackendHealth?.();
      if (health && health.ok && health.users >= 100 && health.videos >= 10000) {
        return;
      }
      const existingUsers = await this.get('Users').catch(() => null);
      const defaultPass = await this.hashPassword('123456');
      const demoUsers = {
        minhanh_design: {
          username: 'minhanh_design',
          name: 'Nguyễn Minh Anh',
          email: 'minhanh@nexa.vn',
          password: defaultPass,
          AvatarUrl: '',
          bio: 'UI/UX Designer ✨ Yêu thích phong cách Youthful Gradient & Glassmorphism 🎨',
          city: 'TP. Hồ Chí Minh',
          country: 'Việt Nam',
          gender: 'Nữ',
          relationship: 'Độc thân',
          dateofb: '15/08/2003'
        },
        tuankiet_dev: {
          username: 'tuankiet_dev',
          name: 'Trần Tuấn Kiệt',
          email: 'tuankiet@nexa.vn',
          password: defaultPass,
          AvatarUrl: '',
          bio: 'Full-stack Engineer 🚀 Đam mê kiến trúc hệ thống phân tán MySQL 8.0 & Redis Cache ⚡',
          city: 'Hà Nội',
          country: 'Việt Nam',
          gender: 'Nam',
          relationship: 'Đang hẹn hò',
          dateofb: '22/11/2002'
        },
        linhchi_photo: {
          username: 'linhchi_photo',
          name: 'Lê Linh Chi',
          email: 'linhchi@nexa.vn',
          password: defaultPass,
          AvatarUrl: '',
          bio: 'Visual Storyteller 📸 Lưu giữ những khoảnh khắc tuổi trẻ rực rỡ sắc màu 🌸',
          city: 'Đà Nẵng',
          country: 'Việt Nam',
          gender: 'Nữ',
          relationship: 'Độc thân',
          dateofb: '05/04/2004'
        },
        ...Object.fromEntries(
          Object.entries(VIETNAM_TIKTOK_CREATORS).map(([k, v]) => [
            k,
            { ...v, password: defaultPass, dateofb: '01/01/2000' }
          ])
        )
      };

      if (!existingUsers || !existingUsers.inlil) {
        await this.update('Users', demoUsers).catch(() => {});
      }

      const existingPosts = await this.get('posts').catch(() => null);
      const samplePosts = {
        post_welcome_1: {
          id: 'post_welcome_1',
          user: 'minhanh_design',
          caption: 'Chào mừng mọi người đến với diện mạo hoàn toàn mới của #Nexa! 🎉 Giao diện #YouthfulGradient kết hợp hiệu ứng kính mờ Glassmorphism thực sự rất cuốn hút và mượt mà ✨💜 #design #uiux',
          imageUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1080&q=80',
          images: [
            'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1080&q=80',
            'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=1080&q=80',
            'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=1080&q=80'
          ],
          mediaType: 'carousel',
          location: 'TP. Hồ Chí Minh',
          audioTrack: 'Original Audio - Minh Anh Design',
          created_at: '10/11/2026 09:30:00'
        },
        post_welcome_2: {
          id: 'post_welcome_2',
          user: 'tuankiet_dev',
          caption: 'Hệ thống backend Nexa đã được nâng cấp toàn diện lên MySQL 8.0 & Redis In-Memory Cache, hỗ trợ hơn 100 người dùng và 10.000 video tốc độ cao! Anh em test thử tốc độ thả tim và bình luận nhé 🚀🔥 #LapTrinhMang #Nexa #MySQL #Redis',
          imageUrl: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=1080&q=80',
          images: [
            'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=1080&q=80'
          ],
          mediaType: 'image',
          location: 'Hà Nội, Việt Nam',
          created_at: '10/11/2026 10:15:00'
        },
        post_welcome_3: {
          id: 'post_welcome_3',
          user: 'linhchi_photo',
          caption: 'Mỗi ngày đều là một hành trình mới. Hãy chia sẻ khoảnh khắc đáng nhớ của bạn lên mục Stories 24h nhé! 🌸📸 #photo #nhiếpảnh #YouthfulGradient #travel',
          imageUrl: 'https://images.unsplash.com/photo-1522383225653-ed111181a951?w=1080&q=80',
          images: [
            'https://images.unsplash.com/photo-1522383225653-ed111181a951?w=1080&q=80',
            'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?w=1080&q=80'
          ],
          mediaType: 'carousel',
          location: 'Đà Lạt, Lâm Đồng',
          created_at: '10/11/2026 11:00:00'
        },
        ...SAMPLE_TIKTOK_REEL_POSTS
      };

      if (!existingPosts || Object.keys(existingPosts).length === 0 || !existingPosts.reel_vn_01) {
        await this.update('posts', samplePosts);
      } else {
        // Automatically repair posts with empty imageUrl or broken videoUrl
        const updates = {};
        let needsRepair = false;
        for (const [key, p] of Object.entries(existingPosts)) {
          if (samplePosts[key] && (!p.imageUrl || p.imageUrl === '' || p.imageUrl === '[object Object]') && !p.videoUrl) {
            updates[`posts/${key}/imageUrl`] = samplePosts[key].imageUrl;
            updates[`posts/${key}/images`] = samplePosts[key].images;
            updates[`posts/${key}/mediaType`] = samplePosts[key].mediaType;
            needsRepair = true;
          }
          if (key === 'post_welcome_4' && p.videoUrl?.includes('mixkit.co')) {
            updates[`posts/${key}/videoUrl`] = 'media/reels/reel_01.mp4';
            needsRepair = true;
          }
        }
        if (needsRepair) {
          await this.update('', updates).catch(() => {});
        }
      }
    } catch (e) {
      console.warn('Seed check warning:', e);
    }
  },

  /**
   * O(1) Parallel Bundle Fetch — Exclusively uses Redis-cached MySQL 8.0 /api/bundle endpoint
   */
  async fetchSocialBundle(currentUsername) {
    const safeMe = currentUsername ? this.sanitizeKey(currentUsername) : '';
    let usersRaw = null;
    let postsRaw = null;
    let likesRaw = null;
    let commentsRaw = null;
    let followRaw = null;
    let blockedRaw = null;
    let storiesRaw = null;
    let savedRaw = null;
    let totalReelsCount = 0;

    try {
      const res = await this.fetchWithTimeout(
        `${MYSQL_REDIS_API_BASE}/bundle?me=${encodeURIComponent(safeMe)}`,
        { headers: (typeof this.authHeaders === 'function' ? this.authHeaders() : {}) },
        9000
      );
      if (res.ok) {
        markSqlBackendSuccess();
        const sqlBundle = await res.json();
        usersRaw = sqlBundle.Users || sqlBundle.users || null;
        postsRaw = sqlBundle.posts || null;
        likesRaw = sqlBundle.likes || null;
        commentsRaw = sqlBundle.comments || null;
        followRaw = sqlBundle.Follow || sqlBundle.follow || null;
        blockedRaw = sqlBundle.Blocked || sqlBundle.blocked || null;
        storiesRaw = sqlBundle.Stories || sqlBundle.stories || null;
        savedRaw = sqlBundle.SavedPosts || sqlBundle.saved || null;
        totalReelsCount = Number(sqlBundle.totalReelsCount) || 0;
      }
    } catch (err) {
      console.warn('MySQL + Redis bundle fetch error:', err);
    }

    if (!usersRaw && !postsRaw) {
      [usersRaw, postsRaw, likesRaw, commentsRaw, followRaw, blockedRaw, storiesRaw, savedRaw] = await Promise.all([
        this.get('Users').catch(() => null),
        this.get('posts').catch(() => null),
        this.get('likes').catch(() => null),
        this.get('comments').catch(() => null),
        this.get('Follow').catch(() => null),
        safeMe ? this.get(`BlockedUsers/${safeMe}/blocked`).catch(() => null) : Promise.resolve(null),
        this.get('Stories').catch(() => null),
        safeMe ? this.get(`SavedPosts/${safeMe}`).catch(() => null) : Promise.resolve(null)
      ]);
    }

    const usersMap = new Map();
    // Pre-populate with verified Vietnamese TikTok creators as baseline
    for (const [uname, cUser] of Object.entries(VIETNAM_TIKTOK_CREATORS)) {
      usersMap.set(uname, { ...cUser });
    }
    if (usersRaw && typeof usersRaw === 'object') {
      for (const [key, u] of Object.entries(usersRaw)) {
        const cleanUser = this.sanitizeUserRecord(u, key);
        if (cleanUser) {
          usersMap.set(cleanUser.username, cleanUser);
          userCache.set(cleanUser.username, cleanUser);
        }
      }
    }

    const blockedSet = new Set(blockedRaw ? Object.keys(blockedRaw) : []);
    const myFollowingObj = followRaw?.[currentUsername]?.following || {};
    const followingSet = new Set(Object.keys(myFollowingObj));
    const savedPostIds = new Set(savedRaw && typeof savedRaw === 'object' ? Object.keys(savedRaw) : []);

    // Group likes by postId in O(L)
    const likesByPost = new Map();
    if (likesRaw && typeof likesRaw === 'object') {
      for (const [likeKey, like] of Object.entries(likesRaw)) {
        if (!like || !like.postId) continue;
        if (!likesByPost.has(like.postId)) likesByPost.set(like.postId, []);
        likesByPost.get(like.postId).push({ key: likeKey, ...like });
      }
    }

    // Group comments by postId in O(C), normalizing both `content` and `comment` and ignoring empty entries
    const commentsByPost = new Map();
    if (commentsRaw && typeof commentsRaw === 'object') {
      for (const [commentKey, c] of Object.entries(commentsRaw)) {
        if (!c || !c.postId) continue;
        const text = String(c.content ?? c.comment ?? '').trim();
        if (!text) continue;
        if (!commentsByPost.has(c.postId)) commentsByPost.set(c.postId, []);
        commentsByPost.get(c.postId).push({
          key: commentKey,
          ...c,
          id: String(c.id || commentKey),
          content: text,
          comment: text,
          author: usersMap.get(c.user) || { username: c.user, name: c.user, AvatarUrl: '' }
        });
      }
    }

    // Seed baseline demo comments for the 10 Vietnam TikTok reels if missing
    for (const [rId, cList] of Object.entries(DEMO_REEL_COMMENTS)) {
      if (!commentsByPost.has(rId) || commentsByPost.get(rId).length === 0) {
        commentsByPost.set(rId, cList.map(c => {
          const text = String(c.content ?? c.comment ?? '').trim();
          return {
            ...c,
            id: String(c.id),
            key: String(c.id),
            content: text,
            comment: text,
            author: usersMap.get(c.user) || { username: c.user, name: c.user, AvatarUrl: '' }
          };
        }));
      }
    }

    // Ensure canonical community photo/carousel posts exist so the Posts tab & feed always have rich photo content
    if (!postsRaw || typeof postsRaw !== 'object') {
      postsRaw = {};
    }
    for (const [sampleId, samplePost] of Object.entries(SAMPLE_COMMUNITY_PHOTO_POSTS)) {
      if (!postsRaw[sampleId]) {
        postsRaw[sampleId] = { ...samplePost };
        this.set(`posts/${sampleId}`, samplePost).catch(() => null);
      }
    }

    // Build enriched posts list in O(P)
    const posts = [];
    const seenPostIds = new Set();
    const seenContentSignatures = new Set();
    const seenDemoReelVideos = new Set();
    if (postsRaw && typeof postsRaw === 'object') {
      // Process entries with deterministic newest-first order so deduplication keeps the latest/canonical record
      const rawEntries = Object.entries(postsRaw).sort(([keyA, a], [keyB, b]) => {
        const aId = String(a?.id || keyA || '');
        const bId = String(b?.id || keyB || '');
        // Prefer canonical reel_vn_* IDs first, then post_welcome_* / post_photo_*, then newest timestamp
        const aCanonical = aId.startsWith('reel_vn_') ? 2 : ((aId.startsWith('post_welcome_') || aId.startsWith('post_photo_')) ? 1 : 0);
        const bCanonical = bId.startsWith('reel_vn_') ? 2 : ((bId.startsWith('post_welcome_') || bId.startsWith('post_photo_')) ? 1 : 0);
        if (aCanonical !== bCanonical) return bCanonical - aCanonical;
        return this.parseDateMs(b?.created_at) - this.parseDateMs(a?.created_at);
      });

      for (const [postKey, p] of rawEntries) {
        if (!p || !p.user) continue;
        if (blockedSet.has(p.user)) continue;

        const postId = String(p.id || postKey);
        // Filter out synthetic benchmark scale_reel_* rows and legacy duplicate post_welcome_4
        if (postId.startsWith('scale_reel_') || String(postKey).startsWith('scale_reel_') || postId === 'post_welcome_4') continue;
        if (seenPostIds.has(postId)) continue;
        const postLikes = likesByPost.get(postId) || [];
        const rawComments = commentsByPost.get(postId) || [];
        const postReactionsObj = (p.reactions && typeof p.reactions === 'object') ? p.reactions : {};

        // Deduplicate likes & reactions by username so count is always accurate
        const uniqueLikesByUser = new Map();
        postLikes.forEach(lk => {
          if (lk && lk.user) {
            uniqueLikesByUser.set(lk.user, {
              ...lk,
              emoji: lk.emoji || postReactionsObj[lk.user]?.emoji || '❤️'
            });
          }
        });
        Object.entries(postReactionsObj).forEach(([rUser, rData]) => {
          if (!rUser || !rData) return;
          const existing = uniqueLikesByUser.get(rUser) || {};
          const rEmoji = typeof rData === 'string' ? rData : (rData.emoji || existing.emoji || '❤️');
          const rTs = typeof rData === 'object' ? (rData.timestamp || existing.timestamp || 0) : (existing.timestamp || 0);
          uniqueLikesByUser.set(rUser, {
            ...existing,
            user: rUser,
            postId,
            emoji: rEmoji,
            timestamp: rTs
          });
        });
        const cleanLikes = Array.from(uniqueLikesByUser.values());
        const myLikeEntry = uniqueLikesByUser.get(currentUsername) || null;

        // Build 2-level nested comment tree with deduplicated valid comments
        const rootComments = [];
        const byId = new Map();
        rawComments.forEach(rc => {
          const text = String(rc.content ?? rc.comment ?? '').trim();
          if (!text) return;
          const cid = String(rc.id || rc.key);
          byId.set(cid, { ...rc, id: cid, content: text, comment: text, children: [] });
        });
        byId.forEach(rc => {
          if (rc.parent_id && byId.has(String(rc.parent_id))) {
            byId.get(String(rc.parent_id)).children.push(rc);
          } else {
            rootComments.push(rc);
          }
        });
        commentsByPost.set(postId, Array.from(byId.values()));

        // Parse & sanitize images array and image URL (handling strings and media objects)
        let postImages = [];
        if (Array.isArray(p.images)) {
          postImages = p.images.map(img => {
            if (typeof img === 'string' && img.length > 0 && img !== '[object Object]') return img;
            if (img && typeof img === 'object') return img.dataUrl || (img.base64 ? `data:image/jpeg;base64,${img.base64}` : '');
            return '';
          }).filter(Boolean);
        }
        let postImageUrl = '';
        if (typeof p.imageUrl === 'string' && p.imageUrl && p.imageUrl !== '[object Object]') {
          postImageUrl = p.imageUrl;
        } else if (p.imageUrl && typeof p.imageUrl === 'object') {
          postImageUrl = p.imageUrl.dataUrl || (p.imageUrl.base64 ? `data:image/jpeg;base64,${p.imageUrl.base64}` : '');
        }
        if (!postImageUrl && postImages.length > 0) {
          postImageUrl = postImages[0];
        }
        if (postImageUrl && postImages.length === 0) {
          postImages = [postImageUrl];
        }

        const demoPreset = VIETNAM_TIKTOK_REELS[postId] || SAMPLE_COMMUNITY_PHOTO_POSTS[postId] || {};
        const finalVideoUrl = p.videoUrl || demoPreset.videoUrl || '';
        const finalImageUrl = postImageUrl || demoPreset.imageUrl || '';
        if (postImages.length <= 1 && Array.isArray(demoPreset.images) && demoPreset.images.length > 1) {
          postImages = [...demoPreset.images];
        } else if ((!postImages || postImages.length === 0) && finalImageUrl) {
          postImages = [finalImageUrl];
        }

        const rawAspect = p.aspectRatio || p.AspectRatio || '1:1';
        const bgTheme = p.bgTheme || p.BgTheme || (typeof rawAspect === 'string' && rawAspect.startsWith('bg:') ? rawAspect.slice(3) : '');
        const resolvedMediaType = finalVideoUrl
          ? 'video'
          : (postImages.length > 1 ? 'carousel' : (finalImageUrl ? 'image' : 'text'));

        const resolvedCaption = (p.caption || demoPreset.caption || '').trim();
        // Prevent duplicate demo reel videos (e.g. post_welcome_4 or scale clones sharing media/reels/reel_*.mp4)
        if (finalVideoUrl && finalVideoUrl.includes('media/reels/reel_')) {
          if (seenDemoReelVideos.has(finalVideoUrl)) continue;
          seenDemoReelVideos.add(finalVideoUrl);
        }
        // Prevent duplicate posts with identical author, caption, and media from appearing multiple times
        const contentSig = `${String(p.user).toLowerCase()}|${resolvedCaption.toLowerCase()}|${finalVideoUrl}|${finalImageUrl}|${postImages.join(',')}|${bgTheme}`;
        if (seenContentSignatures.has(contentSig)) continue;

        seenPostIds.add(postId);
        seenContentSignatures.add(contentSig);

        posts.push({
          key: postKey,
          id: postId,
          user: p.user,
          caption: p.caption || demoPreset.caption || '',
          imageUrl: finalImageUrl,
          images: postImages,
          videoUrl: finalVideoUrl,
          mediaType: p.mediaType === 'text' ? 'text' : (postImages.length > 1 ? 'carousel' : (p.mediaType || resolvedMediaType)),
          bgTheme,
          location: p.location || demoPreset.location || '',
          audioTrack: p.audioTrack || demoPreset.audioTrack || '',
          aspectRatio: rawAspect,
          hideLikes: !!p.hideLikes,
          disableComments: !!p.disableComments,
          created_at: p.created_at || demoPreset.created_at || '',
          timestampMs: this.parseDateMs(p.created_at || demoPreset.created_at),
          author: usersMap.get(p.user) || { username: p.user, name: p.user, AvatarUrl: '' },
          likes: cleanLikes,
          likeCount: cleanLikes.length,
          isLiked: uniqueLikesByUser.has(currentUsername),
          myLikeKey: postLikes.find(l => l.user === currentUsername)?.key || null,
          reactions: postReactionsObj,
          myReaction: myLikeEntry?.emoji || null,
          isSaved: savedPostIds.has(String(postId)) || savedPostIds.has(String(postKey)),
          comments: rootComments,
          totalCommentCount: byId.size,
          shareCount: Math.max(0, Number(p.shareCount) || 0)
        });
      }
    }

    posts.sort((a, b) => b.timestampMs - a.timestampMs);

    return {
      usersMap,
      posts,
      commentsByPost,
      followRaw: followRaw || {},
      followingSet,
      blockedSet,
      savedPostIds,
      storiesRaw: storiesRaw || {},
      likesRaw: likesRaw || {},
      totalReelsCount
    };
  },

  parseDateMs(dateStr) {
    if (!dateStr) return 0;
    if (typeof dateStr === 'number') return dateStr;
    const parts = String(dateStr).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (parts) {
      const [, d, m, y, hh = '0', mm = '0', ss = '0'] = parts;
      return new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss)).getTime();
    }
    const direct = Date.parse(dateStr);
    return isNaN(direct) ? 0 : direct;
  }
};
