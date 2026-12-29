'use strict';
// 仓库打点。用户已确认这些地址可以公开（2026-12-29）。增减仓库只改这里。
// x、y 是地图坐标，取该邮编区域的中间位置，不是门牌的精确位置；换地址时要按新邮编重新取点。
const WAREHOUSES = [
  {name: 'LAX', addr: '5343 W Imperial Hwy, Los Angeles, CA 90045', zip: '90045', st: 'CA', x: 83.390, y: 364.636},
  {name: 'Carson', addr: '1351 Charles Willard St, Carson, CA 90746', zip: '90746', st: 'CA', x: 85.563, y: 367.581},
  {name: 'JFK', addr: '148-08 Guy R Brewer Blvd, Jamaica, NY 11434', zip: '11434', st: 'NY', x: 873.698, y: 215.556},
  {name: 'ORD', addr: '475 Supreme Dr, Bensenville, IL 60106', zip: '60106', st: 'IL', x: 632.854, y: 224.541},
  {name: 'MIA', addr: '1530 NW 98th Ct #100, Doral, FL 33172', zip: '33172', st: 'FL', x: 819.109, y: 572.570},
  {name: 'DFW-SWIFTX', addr: '10405 Shady Trail STE 400, Dallas, TX 75220', zip: '75220', st: 'TX', x: 481.286, y: 438.528}
];
