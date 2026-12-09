import React, { useEffect, useState } from 'react';
import {
  ShoppingBag,
  ShoppingCart,
  Utensils,
  Coffee,
  Fuel,
  Car,
  Plane,
  Building2,
  Pill
} from 'lucide-react';

export interface MerchantBrand {
  pattern: RegExp;
  domain: string;
  bg?: string;
  label?: string;
}

const MERCHANT_BRANDS: MerchantBrand[] = [
  // Solicitadas diretamente + grandes marcas BR
  { pattern: /mercadoliv|mercadoli|mercadopago|mp\s*\*|meli\b/i, domain: 'mercadolivre.com.br', bg: '#FFE600', label: 'ML' },
  { pattern: /\bshoulder\b/i, domain: 'shoulder.com.br', bg: '#FFFFFF', label: 'SH' },
  { pattern: /\bamazon\b|\bamzn\b|prime\s*video/i, domain: 'amazon.com', bg: '#FFFFFF', label: 'AZ' },
  { pattern: /\buber\b|uber\s*\*|uber\s*eats/i, domain: 'uber.com', bg: '#000000', label: 'UB' },
  { pattern: /\bifood\b|\bifd\*/i, domain: 'ifood.com.br', bg: '#FFFFFF', label: 'IF' },
  { pattern: /\bvivara\b/i, domain: 'vivara.com.br', bg: '#FFFFFF', label: 'VV' },
  { pattern: /\bofner\b/i, domain: 'ofner.com.br', bg: '#FFFFFF', label: 'OF' },

  // Big Tech, Apps & Assinaturas (Global + US)
  { pattern: /\bapple\b|itunes|app\s*store|icloud/i, domain: 'apple.com', bg: '#FFFFFF', label: 'AP' },
  { pattern: /\bnetflix\b/i, domain: 'netflix.com', bg: '#000000', label: 'NF' },
  { pattern: /\bspotify\b/i, domain: 'spotify.com', bg: '#191414', label: 'SP' },
  { pattern: /\bgoogle\b|g\.co|play\s*store/i, domain: 'google.com', bg: '#FFFFFF', label: 'GO' },
  { pattern: /\byoutube\b/i, domain: 'youtube.com', bg: '#FFFFFF', label: 'YT' },
  { pattern: /\bopenai\b|\bchatgpt\b/i, domain: 'openai.com', bg: '#FFFFFF', label: 'AI' },
  { pattern: /\banthropic\b|\bclaude\b/i, domain: 'anthropic.com', bg: '#F4EFEA', label: 'CL' },
  { pattern: /\bmicrosoft\b|xbox|office\s*365/i, domain: 'microsoft.com', bg: '#FFFFFF', label: 'MS' },
  { pattern: /\badobe\b/i, domain: 'adobe.com', bg: '#FFFFFF', label: 'AD' },
  { pattern: /\bfigma\b/i, domain: 'figma.com', bg: '#1E1E1E', label: 'FG' },
  { pattern: /\bvercel\b/i, domain: 'vercel.com', bg: '#000000', label: 'VC' },
  { pattern: /\bgithub\b/i, domain: 'github.com', bg: '#FFFFFF', label: 'GH' },
  { pattern: /\bcursor\b/i, domain: 'cursor.com', bg: '#000000', label: 'CR' },
  { pattern: /\bsteam\b/i, domain: 'steampowered.com', bg: '#171A21', label: 'ST' },
  { pattern: /\bplaystation\b|\bpsn\b/i, domain: 'playstation.com', bg: '#003791', label: 'PS' },
  { pattern: /\bnintendo\b/i, domain: 'nintendo.com', bg: '#E60012', label: 'NT' },
  { pattern: /\bdisney\b/i, domain: 'disney.com', bg: '#040714', label: 'DS' },
  { pattern: /\bhbo\b|\bmax\.com\b/i, domain: 'max.com', bg: '#002BE7', label: 'MX' },
  { pattern: /\bhulu\b/i, domain: 'hulu.com', bg: '#1CE783', label: 'HL' },
  { pattern: /\bpaypal\b/i, domain: 'paypal.com', bg: '#FFFFFF', label: 'PP' },
  { pattern: /\bstripe\b/i, domain: 'stripe.com', bg: '#635BFF', label: 'ST' },

  // Grandes Varejistas, Eletrônicos & Departamentos (EUA)
  { pattern: /wal-?mart/i, domain: 'walmart.com', bg: '#FFFFFF', label: 'WM' },
  { pattern: /\btarget\b/i, domain: 'target.com', bg: '#FFFFFF', label: 'TG' },
  { pattern: /\bcostco\b/i, domain: 'costco.com', bg: '#FFFFFF', label: 'CO' },
  { pattern: /sam'?s\s*club/i, domain: 'samsclub.com', bg: '#FFFFFF', label: 'SC' },
  { pattern: /best\s*buy|bestbuy/i, domain: 'bestbuy.com', bg: '#0046BE', label: 'BB' },
  { pattern: /\bross\s*(store|dress)/i, domain: 'rossstores.com', bg: '#FFFFFF', label: 'RS' },
  { pattern: /\bmarshalls\b/i, domain: 'marshalls.com', bg: '#FFFFFF', label: 'MS' },
  { pattern: /t\.?j\.?\s*maxx/i, domain: 'tjmaxx.com', bg: '#FFFFFF', label: 'TJ' },
  { pattern: /\bburlington\b/i, domain: 'burlington.com', bg: '#FFFFFF', label: 'BG' },
  { pattern: /home\s*depot/i, domain: 'homedepot.com', bg: '#F96302', label: 'HD' },
  { pattern: /\blowe'?s\b/i, domain: 'lowes.com', bg: '#FFFFFF', label: 'LW' },
  { pattern: /dollar\s*tree/i, domain: 'dollartree.com', bg: '#FFFFFF', label: 'DT' },
  { pattern: /dollar\s*general/i, domain: 'dollargeneral.com', bg: '#FFF200', label: 'DG' },
  { pattern: /five\s*below/i, domain: 'fivebelow.com', bg: '#FFFFFF', label: '5B' },
  { pattern: /\bkohl'?s\b/i, domain: 'kohls.com', bg: '#FFFFFF', label: 'KL' },
  { pattern: /\bmacy'?s\b/i, domain: 'macys.com', bg: '#FFFFFF', label: 'MC' },
  { pattern: /\bnordstrom\b/i, domain: 'nordstrom.com', bg: '#FFFFFF', label: 'ND' },
  { pattern: /bloomingdale/i, domain: 'bloomingdales.com', bg: '#FFFFFF', label: 'BL' },
  { pattern: /saks\s*(fifth|off)?/i, domain: 'saksfifthavenue.com', bg: '#FFFFFF', label: 'SK' },
  { pattern: /neiman\s*marcus/i, domain: 'neimanmarcus.com', bg: '#FFFFFF', label: 'NM' },
  { pattern: /\bdillard'?s\b/i, domain: 'dillards.com', bg: '#FFFFFF', label: 'DL' },
  { pattern: /jcpenney|\bjcp\b/i, domain: 'jcpenney.com', bg: '#FFFFFF', label: 'JC' },
  { pattern: /\bikea\b/i, domain: 'ikea.com', bg: '#0058A3', label: 'IK' },
  { pattern: /box\s*lunch|boxlunch/i, domain: 'boxlunch.com', bg: '#FFFFFF', label: 'BL' },
  { pattern: /hot\s*topic/i, domain: 'hottopic.com', bg: '#000000', label: 'HT' },
  { pattern: /gamestop|game\s*stop/i, domain: 'gamestop.com', bg: '#FFFFFF', label: 'GS' },
  { pattern: /micro\s*center/i, domain: 'microcenter.com', bg: '#FFFFFF', label: 'MC' },
  { pattern: /b\s*&\s*h\s*photo|bhphoto/i, domain: 'bhphotovideo.com', bg: '#FFFFFF', label: 'BH' },
  { pattern: /\blego\b/i, domain: 'lego.com', bg: '#FFCF00', label: 'LG' },
  { pattern: /victoria'?s?\s*secret|\bvs\s*pink\b/i, domain: 'victoriassecret.com', bg: '#FFFFFF', label: 'VS' },
  { pattern: /bath\s*(&|and)?\s*body/i, domain: 'bathandbodyworks.com', bg: '#FFFFFF', label: 'BB' },

  // Moda, Luxo, Outlets, Esportes & Beleza (EUA + Europa + BR)
  { pattern: /\bnike/i, domain: 'nike.com', bg: '#FFFFFF', label: 'NK' },
  { pattern: /\badidas/i, domain: 'adidas.com', bg: '#FFFFFF', label: 'AD' },
  { pattern: /\bvans\b|\bvans\s/i, domain: 'vans.com', bg: '#FFFFFF', label: 'VN' },
  { pattern: /\blacoste/i, domain: 'lacoste.com', bg: '#FFFFFF', label: 'LC' },
  { pattern: /\bhurley/i, domain: 'hurley.com', bg: '#FFFFFF', label: 'HR' },
  { pattern: /under\s*armour/i, domain: 'underarmour.com', bg: '#000000', label: 'UA' },
  { pattern: /new\s*balance/i, domain: 'newbalance.com', bg: '#FFFFFF', label: 'NB' },
  { pattern: /\bpuma\b/i, domain: 'puma.com', bg: '#FFFFFF', label: 'PM' },
  { pattern: /\breebok\b/i, domain: 'reebok.com', bg: '#FFFFFF', label: 'RB' },
  { pattern: /\bconverse\b/i, domain: 'converse.com', bg: '#FFFFFF', label: 'CV' },
  { pattern: /\bskechers\b/i, domain: 'skechers.com', bg: '#FFFFFF', label: 'SK' },
  { pattern: /foot\s*locker/i, domain: 'footlocker.com', bg: '#FFFFFF', label: 'FL' },
  { pattern: /champs\s*sports/i, domain: 'champssports.com', bg: '#FFFFFF', label: 'CS' },
  { pattern: /finish\s*line/i, domain: 'finishline.com', bg: '#FFFFFF', label: 'FN' },
  { pattern: /\bjd\s*sports\b/i, domain: 'jdsports.com', bg: '#FFFFFF', label: 'JD' },
  { pattern: /\blululemon\b/i, domain: 'lululemon.com', bg: '#FFFFFF', label: 'LL' },
  { pattern: /\baloyoga\b|alo\s*yoga/i, domain: 'aloyoga.com', bg: '#FFFFFF', label: 'AL' },
  { pattern: /\bvuori\b/i, domain: 'vuori.com', bg: '#FFFFFF', label: 'VR' },
  { pattern: /\bskims\b/i, domain: 'skims.com', bg: '#FFFFFF', label: 'SK' },
  { pattern: /tommy\s*hilfiger/i, domain: 'tommy.com', bg: '#FFFFFF', label: 'TH' },
  { pattern: /calvin\s*klein/i, domain: 'calvinklein.us', bg: '#FFFFFF', label: 'CK' },
  { pattern: /ralph\s*lauren|polo\s*ralph/i, domain: 'ralphlauren.com', bg: '#FFFFFF', label: 'RL' },
  { pattern: /michael\s*kors/i, domain: 'michaelkors.com', bg: '#FFFFFF', label: 'MK' },
  { pattern: /\bcoach\b/i, domain: 'coach.com', bg: '#FFFFFF', label: 'CH' },
  { pattern: /kate\s*spade/i, domain: 'katespade.com', bg: '#FFFFFF', label: 'KS' },
  { pattern: /tory\s*burch/i, domain: 'toryburch.com', bg: '#FFFFFF', label: 'TB' },
  { pattern: /carter'?s|oshkosh/i, domain: 'carters.com', bg: '#FFFFFF', label: 'CT' },
  { pattern: /\bgap\b/i, domain: 'gap.com', bg: '#002855', label: 'GP' },
  { pattern: /old\s*navy/i, domain: 'oldnavy.com', bg: '#003764', label: 'ON' },
  { pattern: /banana\s*republic/i, domain: 'bananarepublic.com', bg: '#FFFFFF', label: 'BR' },
  { pattern: /abercrombie/i, domain: 'abercrombie.com', bg: '#FFFFFF', label: 'AF' },
  { pattern: /\bhollister\b/i, domain: 'hollisterco.com', bg: '#FFFFFF', label: 'HL' },
  { pattern: /american\s*eagle|\bae\s*outfitters/i, domain: 'ae.com', bg: '#FFFFFF', label: 'AE' },
  { pattern: /aeropostale/i, domain: 'aeropostale.com', bg: '#FFFFFF', label: 'AR' },
  { pattern: /forever\s*21/i, domain: 'forever21.com', bg: '#FFFFFF', label: 'F21' },
  { pattern: /urban\s*outfitters/i, domain: 'urbanoutfitters.com', bg: '#FFFFFF', label: 'UO' },
  { pattern: /\banthropologie\b/i, domain: 'anthropologie.com', bg: '#FFFFFF', label: 'AN' },
  { pattern: /north\s*face/i, domain: 'thenorthface.com', bg: '#FFFFFF', label: 'NF' },
  { pattern: /\bpatagonia\b/i, domain: 'patagonia.com', bg: '#FFFFFF', label: 'PT' },
  { pattern: /columbia\s*sports|columbia\s*store/i, domain: 'columbia.com', bg: '#FFFFFF', label: 'CL' },
  { pattern: /\btimberland\b/i, domain: 'timberland.com', bg: '#FFFFFF', label: 'TB' },
  { pattern: /\bbirkenstock\b/i, domain: 'birkenstock.com', bg: '#FFFFFF', label: 'BK' },
  { pattern: /dr\.?\s*martens/i, domain: 'drmartens.com', bg: '#000000', label: 'DM' },
  { pattern: /\bh\s*&\s*m\b/i, domain: 'hm.com', bg: '#FFFFFF', label: 'HM' },
  { pattern: /\buniqlo\b/i, domain: 'uniqlo.com', bg: '#FF0000', label: 'UQ' },
  { pattern: /\blevi'?s\b/i, domain: 'levi.com', bg: '#FFFFFF', label: 'LV' },
  { pattern: /\bguess\b/i, domain: 'guess.com', bg: '#FFFFFF', label: 'GS' },
  { pattern: /\bcrocs\b/i, domain: 'crocs.com', bg: '#FFFFFF', label: 'CR' },
  { pattern: /\boakley\b/i, domain: 'oakley.com', bg: '#FFFFFF', label: 'OK' },
  { pattern: /sunglass\s*hut/i, domain: 'sunglasshut.com', bg: '#FFFFFF', label: 'SG' },
  { pattern: /ray-?ban/i, domain: 'ray-ban.com', bg: '#FFFFFF', label: 'RB' },
  { pattern: /\bpandora\b/i, domain: 'pandora.net', bg: '#FFFFFF', label: 'PD' },
  { pattern: /\bswarovski\b/i, domain: 'swarovski.com', bg: '#FFFFFF', label: 'SW' },
  { pattern: /\bswatch\b/i, domain: 'swatch.com', bg: '#FFFFFF', label: 'ST' },
  { pattern: /\bulta\b/i, domain: 'ulta.com', bg: '#FFFFFF', label: 'UL' },
  { pattern: /\bsephora\b/i, domain: 'sephora.com', bg: '#000000', label: 'SP' },
  { pattern: /kiko\s*milano|kiko\s*cosmetics/i, domain: 'kikocosmetics.com', bg: '#FFFFFF', label: 'KK' },
  { pattern: /\bglossier\b/i, domain: 'glossier.com', bg: '#FFFFFF', label: 'GL' },
  { pattern: /\bkiehl'?s\b/i, domain: 'kiehls.com', bg: '#FFFFFF', label: 'KH' },
  { pattern: /l'?occitane/i, domain: 'loccitane.com', bg: '#FFFFFF', label: 'LO' },
  { pattern: /\brituals\b/i, domain: 'rituals.com', bg: '#000000', label: 'RT' },
  { pattern: /\blush\b/i, domain: 'lush.com', bg: '#000000', label: 'LS' },
  { pattern: /\bzara\b/i, domain: 'zara.com', bg: '#FFFFFF', label: 'ZR' },
  { pattern: /\bbershka\b/i, domain: 'bershka.com', bg: '#FFFFFF', label: 'BK' },
  { pattern: /pull\s*(&|and)?\s*bear/i, domain: 'pullandbear.com', bg: '#FFFFFF', label: 'PB' },
  { pattern: /\bstradivarius\b/i, domain: 'stradivarius.com', bg: '#FFFFFF', label: 'ST' },
  { pattern: /massimo\s*dutti/i, domain: 'massimodutti.com', bg: '#FFFFFF', label: 'MD' },
  { pattern: /\bmango\b|punto\s*fa/i, domain: 'mango.com', bg: '#FFFFFF', label: 'MG' },
  { pattern: /\bprimark\b/i, domain: 'primark.com', bg: '#FFFFFF', label: 'PM' },
  { pattern: /el\s*corte\s*ingles/i, domain: 'elcorteingles.es', bg: '#FFFFFF', label: 'EC' },
  { pattern: /galeries\s*lafayette/i, domain: 'galerieslafayette.com', bg: '#FFFFFF', label: 'GL' },
  { pattern: /\bprintemps\b/i, domain: 'printemps.com', bg: '#FFFFFF', label: 'PR' },
  { pattern: /le\s*bon\s*marche/i, domain: 'lebonmarche.com', bg: '#FFFFFF', label: 'BM' },
  { pattern: /\brinascente\b/i, domain: 'rinascente.it', bg: '#FFFFFF', label: 'RN' },
  { pattern: /\bharrods\b/i, domain: 'harrods.com', bg: '#FFFFFF', label: 'HR' },
  { pattern: /\bselfridges\b/i, domain: 'selfridges.com', bg: '#FFDF00', label: 'SF' },
  { pattern: /\bfnac\b/i, domain: 'fnac.com', bg: '#E1A925', label: 'FN' },
  { pattern: /media\s*markt|mediamarkt/i, domain: 'mediamarkt.com', bg: '#DF0000', label: 'MM' },
  { pattern: /louis\s*vuitton|\blvmh\b/i, domain: 'louisvuitton.com', bg: '#FFFFFF', label: 'LV' },
  { pattern: /\bgucci\b/i, domain: 'gucci.com', bg: '#FFFFFF', label: 'GC' },
  { pattern: /\bprada\b/i, domain: 'prada.com', bg: '#FFFFFF', label: 'PR' },
  { pattern: /\bdior\b|christian\s*dior/i, domain: 'dior.com', bg: '#FFFFFF', label: 'DR' },
  { pattern: /\bchanel\b/i, domain: 'chanel.com', bg: '#FFFFFF', label: 'CN' },
  { pattern: /\bhermes\b/i, domain: 'hermes.com', bg: '#FFFFFF', label: 'HM' },
  { pattern: /\bbalenciaga\b/i, domain: 'balenciaga.com', bg: '#FFFFFF', label: 'BL' },
  { pattern: /saint\s*laurent|\bysl\b/i, domain: 'ysl.com', bg: '#000000', label: 'YSL' },
  { pattern: /\bburberry\b/i, domain: 'burberry.com', bg: '#FFFFFF', label: 'BB' },
  { pattern: /\bfendi\b/i, domain: 'fendi.com', bg: '#FFFFFF', label: 'FD' },
  { pattern: /\bversace\b/i, domain: 'versace.com', bg: '#FFFFFF', label: 'VS' },
  { pattern: /\bvalentino\b/i, domain: 'valentino.com', bg: '#FFFFFF', label: 'VL' },
  { pattern: /\bcartier\b/i, domain: 'cartier.com', bg: '#FFFFFF', label: 'CT' },
  { pattern: /\btiffany\b/i, domain: 'tiffany.com', bg: '#81D8D0', label: 'TF' },
  { pattern: /\bmoncler\b/i, domain: 'moncler.com', bg: '#FFFFFF', label: 'MC' },
  { pattern: /golden\s*goose/i, domain: 'goldengoose.com', bg: '#FFFFFF', label: 'GG' },
  { pattern: /duty\s*free|\bdufry\b|\bheinemann\b/i, domain: 'dufry.com', bg: '#FFFFFF', label: 'DF' },
  { pattern: /\bshein\b/i, domain: 'shein.com', bg: '#000000', label: 'SN' },
  { pattern: /\bshopee\b/i, domain: 'shopee.com.br', bg: '#FFFFFF', label: 'SH' },
  { pattern: /\bmagalu\b|magazine\s*luiza/i, domain: 'magazineluiza.com.br', bg: '#0086FF', label: 'MG' },
  { pattern: /\brenner\b/i, domain: 'lojasrenner.com.br', bg: '#FFFFFF', label: 'RN' },
  { pattern: /\bfarm\b/i, domain: 'farmrio.com.br', bg: '#FFFFFF', label: 'FM' },
  { pattern: /\barezzo\b/i, domain: 'arezzo.com.br', bg: '#FFFFFF', label: 'AR' },
  { pattern: /\bhavaianas\b/i, domain: 'havaianas.com.br', bg: '#FFFFFF', label: 'HV' },
  { pattern: /\bboticario\b/i, domain: 'boticario.com.br', bg: '#FFFFFF', label: 'BT' },
  { pattern: /\bnatura\b/i, domain: 'natura.com.br', bg: '#FFFFFF', label: 'NT' },
  { pattern: /\bcentauro\b/i, domain: 'centauro.com.br', bg: '#FFFFFF', label: 'CT' },
  { pattern: /\bdecathlon\b/i, domain: 'decathlon.com.br', bg: '#0082C3', label: 'DC' },
  { pattern: /\bfast\s*shop\b/i, domain: 'fastshop.com.br', bg: '#FFFFFF', label: 'FS' },

  // Supermercados, Conveniência & Farmácias (EUA + Europa + BR)
  { pattern: /\bpublix\b/i, domain: 'publix.com', bg: '#FFFFFF', label: 'PX' },
  { pattern: /whole\s*foods/i, domain: 'wholefoodsmarket.com', bg: '#FFFFFF', label: 'WF' },
  { pattern: /trader\s*joe/i, domain: 'traderjoes.com', bg: '#FFFFFF', label: 'TJ' },
  { pattern: /\baldi\b/i, domain: 'aldi.us', bg: '#FFFFFF', label: 'AL' },
  { pattern: /\blidl\b/i, domain: 'lidl.com', bg: '#FFFFFF', label: 'LD' },
  { pattern: /\bmercadona\b/i, domain: 'mercadona.es', bg: '#FFFFFF', label: 'MD' },
  { pattern: /pingo\s*doce/i, domain: 'pingodoce.pt', bg: '#FFFFFF', label: 'PD' },
  { pattern: /\bcontinente\b/i, domain: 'continente.pt', bg: '#FFFFFF', label: 'CN' },
  { pattern: /\bauchan\b/i, domain: 'auchan.fr', bg: '#FFFFFF', label: 'AU' },
  { pattern: /\bmonoprix\b/i, domain: 'monoprix.fr', bg: '#FFFFFF', label: 'MP' },
  { pattern: /\bfranprix\b/i, domain: 'franprix.fr', bg: '#FFFFFF', label: 'FP' },
  { pattern: /\besselunga\b/i, domain: 'esselunga.it', bg: '#FFFFFF', label: 'ES' },
  { pattern: /\bconad\b/i, domain: 'conad.it', bg: '#FFFFFF', label: 'CN' },
  { pattern: /albert\s*heijn|\bah\.nl\b/i, domain: 'ah.nl', bg: '#FFFFFF', label: 'AH' },
  { pattern: /\brewe\b/i, domain: 'rewe.de', bg: '#FFFFFF', label: 'RW' },
  { pattern: /\bedeka\b/i, domain: 'edeka.de', bg: '#FFFFFF', label: 'ED' },
  { pattern: /\beataly\b/i, domain: 'eataly.com', bg: '#FFFFFF', label: 'ET' },
  { pattern: /\bkroger\b/i, domain: 'kroger.com', bg: '#FFFFFF', label: 'KR' },
  { pattern: /\bsafeway\b/i, domain: 'safeway.com', bg: '#FFFFFF', label: 'SW' },
  { pattern: /winn-?dixie/i, domain: 'winndixie.com', bg: '#FFFFFF', label: 'WD' },
  { pattern: /\bsprouts\b/i, domain: 'sprouts.com', bg: '#FFFFFF', label: 'SP' },
  { pattern: /\berewhon\b/i, domain: 'erewhon.com', bg: '#FFFFFF', label: 'ER' },
  { pattern: /\bcvs\b/i, domain: 'cvs.com', bg: '#FFFFFF', label: 'CVS' },
  { pattern: /walgreens/i, domain: 'walgreens.com', bg: '#FFFFFF', label: 'WG' },
  { pattern: /rite\s*aid/i, domain: 'riteaid.com', bg: '#FFFFFF', label: 'RA' },
  { pattern: /\bboots\b/i, domain: 'boots.com', bg: '#FFFFFF', label: 'BT' },
  { pattern: /7-?eleven|\b7-?11\b/i, domain: '7-eleven.com', bg: '#FFFFFF', label: '7E' },
  { pattern: /\bwawa\b/i, domain: 'wawa.com', bg: '#FFFFFF', label: 'WW' },
  { pattern: /circle\s*k/i, domain: 'circlek.com', bg: '#FFFFFF', label: 'CK' },
  { pattern: /\bsheetz\b/i, domain: 'sheetz.com', bg: '#FFFFFF', label: 'SZ' },
  { pattern: /buc-?ee/i, domain: 'buc-ees.com', bg: '#FFFFFF', label: 'BE' },
  { pattern: /\bcarrefour\b/i, domain: 'carrefour.com.br', bg: '#FFFFFF', label: 'CR' },
  { pattern: /pao\s*de\s*acucar|paodeacucar/i, domain: 'paodeacucar.com', bg: '#FFFFFF', label: 'PA' },
  { pattern: /\bdrogasil\b/i, domain: 'drogasil.com.br', bg: '#FFFFFF', label: 'DR' },
  { pattern: /droga\s*raia|\braia\b/i, domain: 'drogaraia.com.br', bg: '#FFFFFF', label: 'DR' },
  { pattern: /\bcobasi\b/i, domain: 'cobasi.com.br', bg: '#FFFFFF', label: 'CB' },
  { pattern: /\bpetz\b/i, domain: 'petz.com.br', bg: '#FFFFFF', label: 'PZ' },
  { pattern: /\bpetco\b/i, domain: 'petco.com', bg: '#FFFFFF', label: 'PC' },
  { pattern: /petsmart/i, domain: 'petsmart.com', bg: '#FFFFFF', label: 'PS' },

  // Restaurantes, Fast-food, Cafés, Sorveterias & Delivery (EUA + Europa + BR)
  { pattern: /\bstarbucks\b/i, domain: 'starbucks.com', bg: '#FFFFFF', label: 'SB' },
  { pattern: /pret\s*a\s*manger/i, domain: 'pret.com', bg: '#FFFFFF', label: 'PM' },
  { pattern: /costa\s*coffee/i, domain: 'costacoffee.com', bg: '#FFFFFF', label: 'CC' },
  { pattern: /joe\s*(&|and)?\s*the\s*juice/i, domain: 'joejuice.com', bg: '#FFFFFF', label: 'JJ' },
  { pattern: /\bladuree\b/i, domain: 'laduree.fr', bg: '#FFFFFF', label: 'LD' },
  { pattern: /\bamorino\b/i, domain: 'amorino.com', bg: '#FFFFFF', label: 'AM' },
  { pattern: /\bvenchi\b/i, domain: 'venchi.com', bg: '#FFFFFF', label: 'VN' },
  { pattern: /paul\s*(boulangerie|bakery|paris|cafe)/i, domain: 'paul.fr', bg: '#FFFFFF', label: 'PL' },
  { pattern: /blue\s*bottle/i, domain: 'bluebottlecoffee.com', bg: '#FFFFFF', label: 'BB' },
  { pattern: /tim\s*hortons/i, domain: 'timhortons.com', bg: '#FFFFFF', label: 'TH' },
  { pattern: /\bcrumbl\b/i, domain: 'crumblcookies.com', bg: '#FFFFFF', label: 'CR' },
  { pattern: /levain\s*bakery/i, domain: 'levainbakery.com', bg: '#FFFFFF', label: 'LB' },
  { pattern: /magnolia\s*bakery/i, domain: 'magnoliabakery.com', bg: '#FFFFFF', label: 'MB' },
  { pattern: /\bsweetgreen\b/i, domain: 'sweetgreen.com', bg: '#FFFFFF', label: 'SG' },
  { pattern: /mcdonald|arcos\s*dourados/i, domain: 'mcdonalds.com', bg: '#DA291C', label: 'MC' },
  { pattern: /burger\s*king|\bbk\b/i, domain: 'bk.com', bg: '#FFFFFF', label: 'BK' },
  { pattern: /\bwendy'?s\b/i, domain: 'wendys.com', bg: '#FFFFFF', label: 'WN' },
  { pattern: /taco\s*bell/i, domain: 'tacobell.com', bg: '#FFFFFF', label: 'TB' },
  { pattern: /chick-?fil-?a/i, domain: 'chick-fil-a.com', bg: '#FFFFFF', label: 'CF' },
  { pattern: /\bpopeyes\b/i, domain: 'popeyes.com', bg: '#FFFFFF', label: 'PP' },
  { pattern: /\bkfc\b|kentucky\s*fried/i, domain: 'kfc.com', bg: '#FFFFFF', label: 'KFC' },
  { pattern: /\bsubway\b/i, domain: 'subway.com', bg: '#FFFFFF', label: 'SB' },
  { pattern: /\bchipotle\b/i, domain: 'chipotle.com', bg: '#FFFFFF', label: 'CP' },
  { pattern: /five\s*guys/i, domain: 'fiveguys.com', bg: '#FFFFFF', label: '5G' },
  { pattern: /shake\s*shack/i, domain: 'shakeshack.com', bg: '#FFFFFF', label: 'SS' },
  { pattern: /in-?n-?out/i, domain: 'in-n-out.com', bg: '#FFFFFF', label: 'IO' },
  { pattern: /panda\s*express/i, domain: 'pandaexpress.com', bg: '#FFFFFF', label: 'PE' },
  { pattern: /\bpanera\b/i, domain: 'panerabread.com', bg: '#FFFFFF', label: 'PB' },
  { pattern: /\bihop\b/i, domain: 'ihop.com', bg: '#FFFFFF', label: 'IH' },
  { pattern: /\bdenny'?s\b/i, domain: 'dennys.com', bg: '#FFFFFF', label: 'DN' },
  { pattern: /waffle\s*house/i, domain: 'wafflehouse.com', bg: '#FFF200', label: 'WH' },
  { pattern: /olive\s*garden/i, domain: 'olivegarden.com', bg: '#FFFFFF', label: 'OG' },
  { pattern: /cheesecake\s*fact/i, domain: 'thecheesecakefactory.com', bg: '#FFFFFF', label: 'CF' },
  { pattern: /red\s*lobster/i, domain: 'redlobster.com', bg: '#FFFFFF', label: 'RL' },
  { pattern: /longhorn/i, domain: 'longhornsteakhouse.com', bg: '#FFFFFF', label: 'LH' },
  { pattern: /texas\s*roadhouse/i, domain: 'texasroadhouse.com', bg: '#FFFFFF', label: 'TR' },
  { pattern: /applebee/i, domain: 'applebees.com', bg: '#FFFFFF', label: 'AB' },
  { pattern: /\bchili'?s\b/i, domain: 'chilis.com', bg: '#FFFFFF', label: 'CH' },
  { pattern: /tgi\s*friday/i, domain: 'tgifridays.com', bg: '#FFFFFF', label: 'TG' },
  { pattern: /\bhooters\b/i, domain: 'hooters.com', bg: '#FFFFFF', label: 'HT' },
  { pattern: /buffalo\s*wild/i, domain: 'buffalowildwings.com', bg: '#FFF200', label: 'BW' },
  { pattern: /raising\s*cane/i, domain: 'raisingcanes.com', bg: '#FFFFFF', label: 'RC' },
  { pattern: /jersey\s*mike/i, domain: 'jerseymikes.com', bg: '#FFFFFF', label: 'JM' },
  { pattern: /bubba\s*gump/i, domain: 'bubbagump.com', bg: '#FFFFFF', label: 'BG' },
  { pattern: /hard\s*rock/i, domain: 'hardrock.com', bg: '#FFFFFF', label: 'HR' },
  { pattern: /\boutback\b/i, domain: 'outback.com', bg: '#FFFFFF', label: 'OB' },
  { pattern: /\bdomino'?s\b/i, domain: 'dominos.com', bg: '#FFFFFF', label: 'DM' },
  { pattern: /pizza\s*hut/i, domain: 'pizzahut.com', bg: '#FFFFFF', label: 'PH' },
  { pattern: /papa\s*john/i, domain: 'papajohns.com', bg: '#FFFFFF', label: 'PJ' },
  { pattern: /little\s*caesars/i, domain: 'littlecaesars.com', bg: '#FFFFFF', label: 'LC' },
  { pattern: /\bdunkin/i, domain: 'dunkindonuts.com', bg: '#FFFFFF', label: 'DD' },
  { pattern: /krispy\s*kreme/i, domain: 'krispykreme.com', bg: '#FFFFFF', label: 'KK' },
  { pattern: /haagen-?dazs/i, domain: 'icecream.com', bg: '#FFFFFF', label: 'HD' },
  { pattern: /baskin-?robbins/i, domain: 'baskinrobbins.com', bg: '#FFFFFF', label: 'BR' },
  { pattern: /ben\s*(&|and)?\s*jerry/i, domain: 'benjerry.com', bg: '#FFFFFF', label: 'BJ' },
  { pattern: /dairy\s*queen/i, domain: 'dairyqueen.com', bg: '#FFFFFF', label: 'DQ' },
  { pattern: /cold\s*stone/i, domain: 'coldstonecreamery.com', bg: '#FFFFFF', label: 'CS' },
  { pattern: /\bjamba\b/i, domain: 'jamba.com', bg: '#FFFFFF', label: 'JB' },
  { pattern: /\bnespresso\b/i, domain: 'nespresso.com', bg: '#000000', label: 'NP' },
  { pattern: /cacau\s*show/i, domain: 'cacaushow.com.br', bg: '#FFFFFF', label: 'CS' },
  { pattern: /\bkopenhagen\b/i, domain: 'kopenhagen.com.br', bg: '#FFFFFF', label: 'KP' },
  { pattern: /doordash/i, domain: 'doordash.com', bg: '#FFFFFF', label: 'DD' },
  { pattern: /grubhub/i, domain: 'grubhub.com', bg: '#FFFFFF', label: 'GH' },
  { pattern: /instacart/i, domain: 'instacart.com', bg: '#FFFFFF', label: 'IC' },
  { pattern: /postmates/i, domain: 'postmates.com', bg: '#000000', label: 'PM' },
  { pattern: /\bglovo\b/i, domain: 'glovoapp.com', bg: '#FFC244', label: 'GV' },
  { pattern: /\bdeliveroo\b/i, domain: 'deliveroo.com', bg: '#00CCBC', label: 'DR' },
  { pattern: /just\s*eat/i, domain: 'justeat.com', bg: '#FF8000', label: 'JE' },

  // Mobilidade, Companhias Aéreas, Trens, Metrô, Hotéis, Parques & Turismo (EUA + Europa)
  { pattern: /\blyft\b/i, domain: 'lyft.com', bg: '#FFFFFF', label: 'LY' },
  { pattern: /\bwaymo\b/i, domain: 'waymo.com', bg: '#FFFFFF', label: 'WM' },
  { pattern: /\bbolt\b|\bbolt\.eu\b/i, domain: 'bolt.eu', bg: '#34D186', label: 'BT' },
  { pattern: /free\s*now|freenow/i, domain: 'free-now.com', bg: '#FFFFFF', label: 'FN' },
  { pattern: /\bcabify\b/i, domain: 'cabify.com', bg: '#7145D6', label: 'CB' },
  { pattern: /\blime\b|lime\*|li\.me/i, domain: 'li.me', bg: '#00DD00', label: 'LM' },
  { pattern: /\bairbnb\b/i, domain: 'airbnb.com', bg: '#FFFFFF', label: 'AB' },
  { pattern: /\bbooking\b/i, domain: 'booking.com', bg: '#003580', label: 'BK' },
  { pattern: /\bexpedia\b/i, domain: 'expedia.com', bg: '#FFFFFF', label: 'EX' },
  { pattern: /hotels\.com/i, domain: 'hotels.com', bg: '#FFFFFF', label: 'HT' },
  { pattern: /\bagoda\b/i, domain: 'agoda.com', bg: '#FFFFFF', label: 'AG' },
  { pattern: /\bkayak\b/i, domain: 'kayak.com', bg: '#FF690F', label: 'KY' },
  { pattern: /skyscanner/i, domain: 'skyscanner.net', bg: '#0770E3', label: 'SS' },
  { pattern: /\bdecolar\b/i, domain: 'decolar.com', bg: '#FFFFFF', label: 'DC' },
  { pattern: /\bomio\b/i, domain: 'omio.com', bg: '#132968', label: 'OM' },
  { pattern: /getyourguide/i, domain: 'getyourguide.com', bg: '#FF5533', label: 'GY' },
  { pattern: /\bviator\b/i, domain: 'viator.com', bg: '#FFFFFF', label: 'VT' },
  { pattern: /\btiqets\b/i, domain: 'tiqets.com', bg: '#FFFFFF', label: 'TQ' },
  { pattern: /\bklook\b/i, domain: 'klook.com', bg: '#FF5B00', label: 'KL' },
  { pattern: /\bcivitatis\b/i, domain: 'civitatis.com', bg: '#FFFFFF', label: 'CV' },
  { pattern: /tripadvisor/i, domain: 'tripadvisor.com', bg: '#34E0A1', label: 'TA' },
  { pattern: /ticketmaster/i, domain: 'ticketmaster.com', bg: '#026CDF', label: 'TM' },
  { pattern: /\bstubhub\b/i, domain: 'stubhub.com', bg: '#FFFFFF', label: 'SH' },
  { pattern: /american\s*air|\baa\.com\b/i, domain: 'aa.com', bg: '#FFFFFF', label: 'AA' },
  { pattern: /delta\s*air/i, domain: 'delta.com', bg: '#FFFFFF', label: 'DL' },
  { pattern: /united\s*air/i, domain: 'united.com', bg: '#FFFFFF', label: 'UA' },
  { pattern: /southwest\s*air/i, domain: 'southwest.com', bg: '#FFFFFF', label: 'WN' },
  { pattern: /\bjetblue\b/i, domain: 'jetblue.com', bg: '#FFFFFF', label: 'JB' },
  { pattern: /spirit\s*air/i, domain: 'spirit.com', bg: '#FFEC00', label: 'NK' },
  { pattern: /frontier\s*air/i, domain: 'flyfrontier.com', bg: '#FFFFFF', label: 'F9' },
  { pattern: /\blatam\b/i, domain: 'latamairlines.com', bg: '#FFFFFF', label: 'LA' },
  { pattern: /\bgol\s*linhas|\bvoegol\b/i, domain: 'voegol.com.br', bg: '#FF5A00', label: 'GL' },
  { pattern: /\bazul\s*linhas|\bvoeazul\b/i, domain: 'voeazul.com.br', bg: '#FFFFFF', label: 'AZ' },
  { pattern: /tap\s*air|flytap|\btap\s*portugal/i, domain: 'flytap.com', bg: '#FFFFFF', label: 'TP' },
  { pattern: /\biberia\b/i, domain: 'iberia.com', bg: '#FFFFFF', label: 'IB' },
  { pattern: /air\s*france/i, domain: 'airfrance.com', bg: '#FFFFFF', label: 'AF' },
  { pattern: /\bklm\b/i, domain: 'klm.com', bg: '#00A1DE', label: 'KLM' },
  { pattern: /lufthansa/i, domain: 'lufthansa.com', bg: '#05164D', label: 'LH' },
  { pattern: /british\s*airways/i, domain: 'britishairways.com', bg: '#FFFFFF', label: 'BA' },
  { pattern: /ita\s*airways/i, domain: 'ita-airways.com', bg: '#FFFFFF', label: 'AZ' },
  { pattern: /swiss\s*(air|intl|international)/i, domain: 'swiss.com', bg: '#FF0000', label: 'LX' },
  { pattern: /\bryanair\b/i, domain: 'ryanair.com', bg: '#073590', label: 'FR' },
  { pattern: /\beasyjet\b/i, domain: 'easyjet.com', bg: '#FF6600', label: 'EJ' },
  { pattern: /\bvueling\b/i, domain: 'vueling.com', bg: '#FFCC00', label: 'VY' },
  { pattern: /\btransavia\b/i, domain: 'transavia.com', bg: '#FFFFFF', label: 'HV' },
  { pattern: /wizz\s*air/i, domain: 'wizzair.com', bg: '#FFFFFF', label: 'W6' },
  { pattern: /\bhertz\b/i, domain: 'hertz.com', bg: '#FFD100', label: 'HZ' },
  { pattern: /\bavis\b/i, domain: 'avis.com', bg: '#FFFFFF', label: 'AV' },
  { pattern: /enterprise\s*rent/i, domain: 'enterprise.com', bg: '#FFFFFF', label: 'EN' },
  { pattern: /budget\s*rent/i, domain: 'budget.com', bg: '#FFFFFF', label: 'BG' },
  { pattern: /alamo\s*rent/i, domain: 'alamo.com', bg: '#FFFFFF', label: 'AL' },
  { pattern: /\bsixt\b/i, domain: 'sixt.com', bg: '#FF5F00', label: 'SX' },
  { pattern: /europcar/i, domain: 'europcar.com', bg: '#008E46', label: 'EC' },
  { pattern: /\bturo\b/i, domain: 'turo.com', bg: '#FFFFFF', label: 'TR' },
  { pattern: /brightline/i, domain: 'gobrightline.com', bg: '#FFFFFF', label: 'BL' },
  { pattern: /\bamtrak\b/i, domain: 'amtrak.com', bg: '#FFFFFF', label: 'AM' },
  { pattern: /eurostar/i, domain: 'eurostar.com', bg: '#FFFFFF', label: 'ES' },
  { pattern: /\bsncf\b|oui\.sncf|ouigo|\btgv\b/i, domain: 'sncf-connect.com', bg: '#FFFFFF', label: 'SN' },
  { pattern: /trenitalia|\bitalo\s*treno\b/i, domain: 'trenitalia.com', bg: '#FFFFFF', label: 'TI' },
  { pattern: /\brenfe\b/i, domain: 'renfe.com', bg: '#FFFFFF', label: 'RF' },
  { pattern: /deutsche\s*bahn|\bdb\s*bahn\b/i, domain: 'bahn.de', bg: '#FFFFFF', label: 'DB' },
  { pattern: /flixbus/i, domain: 'flixbus.com', bg: '#73D700', label: 'FB' },
  { pattern: /\btfl\.gov|\btfl\s*travel|\boyster\s*card/i, domain: 'tfl.gov.uk', bg: '#FFFFFF', label: 'TFL' },
  { pattern: /\bratp\b|navigo/i, domain: 'ratp.fr', bg: '#FFFFFF', label: 'RT' },
  { pattern: /\bmta\b|omny\s*nyc/i, domain: 'mta.info', bg: '#FFFFFF', label: 'MTA' },
  { pattern: /citi\s*bike|citibike/i, domain: 'citibikenyc.com', bg: '#FFFFFF', label: 'CB' },
  { pattern: /sunpass|e-?pass/i, domain: 'sunpass.com', bg: '#FFFFFF', label: 'SP' },
  { pattern: /\bmarriott\b|courtyard|residence\s*inn|ritz-?carlton/i, domain: 'marriott.com', bg: '#FFFFFF', label: 'MR' },
  { pattern: /\bhilton\b|hampton\s*inn|doubletree/i, domain: 'hilton.com', bg: '#FFFFFF', label: 'HL' },
  { pattern: /\bhyatt\b/i, domain: 'hyatt.com', bg: '#FFFFFF', label: 'HY' },
  { pattern: /holiday\s*inn|\bihg\b/i, domain: 'ihg.com', bg: '#FFFFFF', label: 'IHG' },
  { pattern: /\baccor\b|\bibis\b|\bnovotel\b|\bmercure\b|\bsofitel\b|\bpullman\b/i, domain: 'accor.com', bg: '#FFFFFF', label: 'AC' },
  { pattern: /\bmelia\b/i, domain: 'melia.com', bg: '#FFFFFF', label: 'ML' },
  { pattern: /nh\s*hotel/i, domain: 'nh-hotels.com', bg: '#FFFFFF', label: 'NH' },
  { pattern: /four\s*seasons/i, domain: 'fourseasons.com', bg: '#FFFFFF', label: 'FS' },
  { pattern: /universal\s*(studios|orlando|resort|hollywood)?/i, domain: 'universalorlando.com', bg: '#FFFFFF', label: 'UN' },
  { pattern: /\bseaworld\b/i, domain: 'seaworld.com', bg: '#FFFFFF', label: 'SW' },
  { pattern: /busch\s*gardens/i, domain: 'buschgardens.com', bg: '#FFFFFF', label: 'BG' },
  { pattern: /six\s*flags/i, domain: 'sixflags.com', bg: '#FFFFFF', label: 'SF' },
  { pattern: /madame\s*tussauds/i, domain: 'madametussauds.com', bg: '#FFFFFF', label: 'MT' },
  { pattern: /mus[eé]+e?\s*du\s*louvre|\blouvre\b/i, domain: 'louvre.fr', bg: '#FFFFFF', label: 'LV' },
  { pattern: /tour\s*eiffel|toureiffel/i, domain: 'toureiffel.paris', bg: '#FFFFFF', label: 'TE' },
  { pattern: /empire\s*state|\besbnyc\b/i, domain: 'esbnyc.com', bg: '#FFFFFF', label: 'ES' },
  { pattern: /summit\s*one/i, domain: 'summitov.com', bg: '#000000', label: 'SO' },
  { pattern: /kennedy\s*space/i, domain: 'kennedyspacecenter.com', bg: '#FFFFFF', label: 'KS' },
  { pattern: /\bchevron\b/i, domain: 'chevron.com', bg: '#FFFFFF', label: 'CV' },
  { pattern: /exxon|mobil\b/i, domain: 'exxon.com', bg: '#FFFFFF', label: 'EX' },
  { pattern: /\bshell\b/i, domain: 'shell.com', bg: '#FFFFFF', label: 'SH' },
  { pattern: /\bbp\b/i, domain: 'bp.com', bg: '#FFFFFF', label: 'BP' },
  { pattern: /\bsunoco\b/i, domain: 'sunoco.com', bg: '#FFFFFF', label: 'SN' },
  { pattern: /\bvalero\b/i, domain: 'valero.com', bg: '#FFFFFF', label: 'VL' },
  { pattern: /\btexaco\b/i, domain: 'texaco.com', bg: '#FFFFFF', label: 'TX' },
  { pattern: /\btotalenergies\b/i, domain: 'totalenergies.com', bg: '#FFFFFF', label: 'TE' },
  { pattern: /\brepsol\b/i, domain: 'repsol.com', bg: '#FFFFFF', label: 'RP' },
  { pattern: /\bgalp\b/i, domain: 'galp.com', bg: '#FFFFFF', label: 'GP' },
  { pattern: /\btesla\b/i, domain: 'tesla.com', bg: '#FFFFFF', label: 'TS' },
  { pattern: /\bipiranga\b/i, domain: 'ipiranga.com.br', bg: '#FFFFFF', label: 'IP' },
  { pattern: /t-?mobile/i, domain: 't-mobile.com', bg: '#E20074', label: 'TM' },
  { pattern: /at\s*&\s*t|\batt\b/i, domain: 'att.com', bg: '#FFFFFF', label: 'ATT' },
  { pattern: /verizon/i, domain: 'verizon.com', bg: '#FFFFFF', label: 'VZ' },
  { pattern: /mint\s*mobile/i, domain: 'mintmobile.com', bg: '#FFFFFF', label: 'MM' },
  { pattern: /\bvodafone\b/i, domain: 'vodafone.com', bg: '#E60000', label: 'VF' },
  { pattern: /\bairalo\b/i, domain: 'airalo.com', bg: '#FFFFFF', label: 'AR' },
  { pattern: /\bholafly\b/i, domain: 'holafly.com', bg: '#FFFFFF', label: 'HF' },
  { pattern: /\busps\b/i, domain: 'usps.com', bg: '#FFFFFF', label: 'US' },
  { pattern: /\bfedex\b/i, domain: 'fedex.com', bg: '#FFFFFF', label: 'FX' },
  { pattern: /\bdhl\b/i, domain: 'dhl.com', bg: '#FFCC00', label: 'DH' },
  { pattern: /\b99\s*(app|pop|food|taxi)\b|\b99app\b/i, domain: '99app.com', bg: '#FFDC00', label: '99' },
  { pattern: /\brappi\b/i, domain: 'rappi.com.br', bg: '#FF441F', label: 'RP' },
  { pattern: /smart\s*fit/i, domain: 'smartfit.com.br', bg: '#000000', label: 'SF' },
  { pattern: /\bwellhub\b|\bgympass\b/i, domain: 'wellhub.com', bg: '#FFFFFF', label: 'WH' },
  { pattern: /\bcinemark\b/i, domain: 'cinemark.com', bg: '#FFFFFF', label: 'CM' },
  { pattern: /\bamc\b/i, domain: 'amctheatres.com', bg: '#FFFFFF', label: 'AMC' },
  { pattern: /\bsympla\b/i, domain: 'sympla.com.br', bg: '#FFFFFF', label: 'SY' },

  // Processadores POS comuns nos EUA (última prioridade caso a loja não tenha marca própria acima)
  { pattern: /^sq\s*\*/i, domain: 'squareup.com', bg: '#FFFFFF', label: 'SQ' }
];

export function matchMerchantBrand(description: string): MerchantBrand | null {
  if (!description) return null;
  const clean = description
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^[a-z]>/i, '')
    .trim();
  for (const brand of MERCHANT_BRANDS) {
    if (brand.pattern.test(clean)) return brand;
  }
  return null;
}

function renderCategoryPlaceholder(description: string, size: number) {
  const iconSize = Math.round(size * 0.44);
  const s = (description || '').toLowerCase();

  if (/^tst\*|grill|restaur|bistro|kitchen|diner|pizza|burger|sushi|taco|steak|bar\b|pub\b|food|eat|bocas/i.test(s)) {
    return <Utensils size={iconSize} color="#FF8E53" />;
  }
  if (/coffee|cafe|bakery|donut|bagel|gelato|ice\s*cream|creamery/i.test(s)) {
    return <Coffee size={iconSize} color="#FDBA74" />;
  }
  if (/market|grocery|superm|mart\b|foods|deli|convenien|grabscango/i.test(s)) {
    return <ShoppingCart size={iconSize} color="#34D399" />;
  }
  if (/gas|fuel|petrol|station|oil\b|lube/i.test(s)) {
    return <Fuel size={iconSize} color="#FBBF24" />;
  }
  if (/park|garage|valet|toll|rent|car\b|auto|taxi|cab\b|shuttle|limo/i.test(s)) {
    return <Car size={iconSize} color="#60A5FA" />;
  }
  if (/air|flight|airline|airport|travel|cruise/i.test(s)) {
    return <Plane size={iconSize} color="#60A5FA" />;
  }
  if (/hotel|resort|inn\b|suites|lodge|motel/i.test(s)) {
    return <Building2 size={iconSize} color="#A78BFA" />;
  }
  if (/pharm|drug|clinic|medical|dental|health|care\b/i.test(s)) {
    return <Pill size={iconSize} color="#F87171" />;
  }
  return <ShoppingBag size={iconSize} color="#ff5500" />;
}

interface MerchantAvatarProps {
  description: string;
  size?: number;
}

export function MerchantAvatar({ description, size = 38 }: MerchantAvatarProps) {
  const [imgStage, setImgStage] = useState<0 | 1 | 2>(0);
  const brand = matchMerchantBrand(description);

  useEffect(() => {
    setImgStage(0);
  }, [description]);

  if (brand && imgStage < 2) {
    const logoUrl =
      imgStage === 0
        ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(brand.domain)}&sz=128`
        : `https://icons.duckduckgo.com/ip3/${encodeURIComponent(brand.domain)}.ico`;

    return (
      <div
        style={{
          width: size,
          height: size,
          minWidth: size,
          borderRadius: '50%',
          overflow: 'hidden',
          background: brand.bg || '#FFFFFF',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: Math.round(size * 0.16),
          boxSizing: 'border-box'
        }}
      >
        <img
          src={logoUrl}
          alt={description}
          onError={() => setImgStage((prev) => (prev === 0 ? 1 : 2))}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            borderRadius: '50%'
          }}
        />
      </div>
    );
  }

  if (brand?.label) {
    const isLightBg = (brand.bg || '').toUpperCase() === '#FFFFFF' || (brand.bg || '').toUpperCase() === '#FFE600' || (brand.bg || '').toUpperCase() === '#FFCF00';
    return (
      <div
        style={{
          width: size,
          height: size,
          minWidth: size,
          borderRadius: '50%',
          background: brand.bg || '#1F2937',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: isLightBg ? '#111827' : '#FFFFFF',
          fontSize: Math.round(size * 0.34),
          fontWeight: 800,
          letterSpacing: '-0.02em'
        }}
      >
        {brand.label}
      </div>
    );
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        minWidth: size,
        borderRadius: '50%',
        background: 'rgba(255, 85, 0, 0.1)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      {renderCategoryPlaceholder(description, size)}
    </div>
  );
}
