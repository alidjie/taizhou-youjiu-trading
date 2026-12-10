export const TRANSLATION_GLOSSARY: Record<string, Record<string, string>> = {
  zh: {
    "Electric motorcycle":"电动摩托车","Electric bicycle":"电动自行车","Electric motor":"电机","BLDC motor":"BLDC电机",
    "Shock absorber":"减震器","Suspension system":"悬挂系统","Motor controller":"电机控制器","Battery pack":"电池组",
    "Lithium-ion battery":"锂离子电池","Lead-acid battery":"铅酸电池","Rated power":"额定功率","Peak power":"峰值功率",
    "Maximum speed":"最高车速","Driving range":"续航里程","Charging time":"充电时间","Container loading quantity":"集装箱装载量",
    "Commercial invoice":"商业发票","Proforma invoice":"形式发票","Packing list":"装箱单","Payment terms":"付款条件",
    "Spare parts":"备件","Quality inspection":"质量检验"
  },
  fr: {
    "Electric motorcycle":"moto électrique","Electric bicycle":"vélo électrique","Electric motor":"moteur électrique","BLDC motor":"moteur BLDC",
    "Shock absorber":"amortisseur","Suspension system":"système de suspension","Motor controller":"contrôleur de moteur","Battery pack":"bloc-batterie",
    "Lithium-ion battery":"batterie lithium-ion","Lead-acid battery":"batterie au plomb","Rated power":"puissance nominale","Peak power":"puissance de crête",
    "Maximum speed":"vitesse maximale","Driving range":"autonomie","Charging time":"temps de charge","Container loading quantity":"quantité chargée par conteneur",
    "Commercial invoice":"facture commerciale","Proforma invoice":"facture pro forma","Packing list":"liste de colisage","Payment terms":"conditions de paiement",
    "Spare parts":"pièces de rechange","Quality inspection":"contrôle qualité"
  },
  de: {
    "Electric motorcycle":"Elektromotorrad","Electric bicycle":"Elektrofahrrad","Electric motor":"Elektromotor","BLDC motor":"BLDC-Motor",
    "Shock absorber":"Stoßdämpfer","Suspension system":"Fahrwerkssystem","Motor controller":"Motorsteuergerät","Battery pack":"Batteriepack",
    "Lithium-ion battery":"Lithium-Ionen-Batterie","Lead-acid battery":"Blei-Säure-Batterie","Rated power":"Nennleistung","Peak power":"Spitzenleistung",
    "Maximum speed":"Höchstgeschwindigkeit","Driving range":"Reichweite","Charging time":"Ladezeit","Container loading quantity":"Container-Lademenge",
    "Commercial invoice":"Handelsrechnung","Proforma invoice":"Proforma-Rechnung","Packing list":"Packliste","Payment terms":"Zahlungsbedingungen",
    "Spare parts":"Ersatzteile","Quality inspection":"Qualitätsprüfung"
  },
  es: {
    "Electric motorcycle":"motocicleta eléctrica","Electric bicycle":"bicicleta eléctrica","Electric motor":"motor eléctrico","BLDC motor":"motor BLDC",
    "Shock absorber":"amortiguador","Suspension system":"sistema de suspensión","Motor controller":"controlador del motor","Battery pack":"paquete de baterías",
    "Lithium-ion battery":"batería de iones de litio","Lead-acid battery":"batería de plomo-ácido","Rated power":"potencia nominal","Peak power":"potencia máxima",
    "Maximum speed":"velocidad máxima","Driving range":"autonomía","Charging time":"tiempo de carga","Container loading quantity":"cantidad de carga por contenedor",
    "Commercial invoice":"factura comercial","Proforma invoice":"factura proforma","Packing list":"lista de empaque","Payment terms":"condiciones de pago",
    "Spare parts":"repuestos","Quality inspection":"inspección de calidad"
  },
  ar: {
    "Electric motorcycle":"دراجة نارية كهربائية","Electric bicycle":"دراجة كهربائية","Electric motor":"محرك كهربائي","BLDC motor":"محرك BLDC",
    "Shock absorber":"ممتص الصدمات","Suspension system":"نظام التعليق","Motor controller":"وحدة التحكم بالمحرك","Battery pack":"حزمة البطاريات",
    "Lithium-ion battery":"بطارية ليثيوم أيون","Lead-acid battery":"بطارية الرصاص الحمضية","Rated power":"القدرة الاسمية","Peak power":"القدرة القصوى",
    "Maximum speed":"السرعة القصوى","Driving range":"مدى القيادة","Charging time":"وقت الشحن","Container loading quantity":"كمية التحميل في الحاوية",
    "Commercial invoice":"الفاتورة التجارية","Proforma invoice":"الفاتورة الأولية","Packing list":"قائمة التعبئة","Payment terms":"شروط الدفع",
    "Spare parts":"قطع الغيار","Quality inspection":"فحص الجودة"
  },
  ru: {
    "Electric motorcycle":"электрический мотоцикл","Electric bicycle":"электровелосипед","Electric motor":"электродвигатель","BLDC motor":"двигатель BLDC",
    "Shock absorber":"амортизатор","Suspension system":"система подвески","Motor controller":"контроллер двигателя","Battery pack":"аккумуляторный блок",
    "Lithium-ion battery":"литий-ионная батарея","Lead-acid battery":"свинцово-кислотная батарея","Rated power":"номинальная мощность","Peak power":"пиковая мощность",
    "Maximum speed":"максимальная скорость","Driving range":"запас хода","Charging time":"время зарядки","Container loading quantity":"количество загрузки контейнера",
    "Commercial invoice":"коммерческий инвойс","Proforma invoice":"проформа-инвойс","Packing list":"упаковочный лист","Payment terms":"условия оплаты",
    "Spare parts":"запасные части","Quality inspection":"контроль качества"
  },
  pt: {
    "Electric motorcycle":"motocicleta elétrica","Electric bicycle":"bicicleta elétrica","Electric motor":"motor elétrico","BLDC motor":"motor BLDC",
    "Shock absorber":"amortecedor","Suspension system":"sistema de suspensão","Motor controller":"controlador do motor","Battery pack":"conjunto de baterias",
    "Lithium-ion battery":"bateria de íons de lítio","Lead-acid battery":"bateria de chumbo-ácido","Rated power":"potência nominal","Peak power":"potência de pico",
    "Maximum speed":"velocidade máxima","Driving range":"autonomia","Charging time":"tempo de carregamento","Container loading quantity":"quantidade carregada por contêiner",
    "Commercial invoice":"fatura comercial","Proforma invoice":"fatura proforma","Packing list":"lista de embalagem","Payment terms":"condições de pagamento",
    "Spare parts":"peças de reposição","Quality inspection":"inspeção de qualidade"
  }
};

export function getTranslationGlossary(locale: string): string {
  const glossary = TRANSLATION_GLOSSARY[locale];
  if (!glossary) return "";
  return Object.entries(glossary).map(([source, preferred]) => `- ${source}: ${preferred}`).join("\n");
}
