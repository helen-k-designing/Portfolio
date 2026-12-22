export interface SocialLinkItem {
  id: 'instagram' | 'facebook' | 'youtube';
  label: string;
  url: string;
}

export const SITE_CONTACT_CONFIG = {
  brandName: 'Helen K Designing',

  emailjs: {
    serviceId: 'service_k25zbq9',
    templateId: 'template_3nrvo7i',
    publicKey: '-88oyQzB10vkjAp_x',
    toEmail: 'helen.k.designing@gmail.com',
  },

  directContact: {
    email: 'helen.k.designing@gmail.com',
    phoneDisplay: '+380 (63) 475-79-09',
    phoneHref: 'tel:+380634757909',
  },

  messengers: {
    whatsappUrl: 'https://wa.me/380634757909',
  },

  socials: [
    {
      id: 'instagram',
      label: 'Instagram',
      url: 'https://www.instagram.com/helen_k_designing?cnvx=d3pmNzdqaG1seGt3&utm_source=qr',
    },
    {
      id: 'facebook',
      label: 'Facebook',
      url: 'https://www.facebook.com/share/1EvH8ECi48/?mibextid=wwXIfr',
    },
    {
      id: 'youtube',
      label: 'YouTube',
      url: 'https://youtu.be/lMGsHAoToi8',
    },
  ] satisfies SocialLinkItem[],
} as const;