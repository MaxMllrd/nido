import {
  IconBarbell, IconBeach, IconBolt, IconBuildingBank, IconBus, IconCar, IconCat, IconCircle, IconDeviceGamepad2,
  IconDeviceMobile, IconDeviceTv, IconDots, IconDroplet, IconGasStation, IconGlassFull, IconHome, IconHomeShield,
  IconKey, IconMusic, IconPackage, IconPigMoney, IconRepeat, IconShoppingBag, IconSmoking, IconWifi,
} from '@tabler/icons-react'

// Les icônes proposées pour les catégories (le nom est rangé en base, dans homy_categories.icone).
export const ICONES = {
  'shopping-bag': IconShoppingBag, droplet: IconDroplet, bolt: IconBolt, wifi: IconWifi, 'building-bank': IconBuildingBank,
  cat: IconCat, music: IconMusic, 'device-tv': IconDeviceTv, 'home-shield': IconHomeShield, home: IconHome,
  package: IconPackage, key: IconKey, 'pig-money': IconPigMoney, beach: IconBeach, 'glass-full': IconGlassFull,
  dots: IconDots, car: IconCar, 'gas-station': IconGasStation, 'device-mobile': IconDeviceMobile, bus: IconBus,
  barbell: IconBarbell, 'device-gamepad-2': IconDeviceGamepad2, repeat: IconRepeat, smoking: IconSmoking, circle: IconCircle,
}

export function Icone({ nom, size = 16 }: { nom: string; size?: number }) {
  const I = ICONES[nom as keyof typeof ICONES] ?? IconCircle
  return <I size={size} stroke={1.6} aria-hidden />
}

export const COULEURS = ['peche', 'menthe', 'glacier', 'lilas', 'rose', 'sable', 'citron', 'sauge'] as const
