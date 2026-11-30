// 用綠界技術文件上的範例檢查 CheckMacValue 算法：node worker/test/checkmac.test.ts
import assert from 'node:assert/strict';
import { checkMac } from '../src/ecpay.ts';

const params = {
  ChoosePayment: 'ALL',
  EncryptType: 1,
  ItemName: 'Apple iphone 15',
  MerchantID: '3002607',
  MerchantTradeDate: '2023/03/12 15:30:23',
  MerchantTradeNo: 'ecpay20230312153023',
  PaymentType: 'aio',
  ReturnURL: 'https://www.ecpay.com.tw/receive.php',
  TotalAmount: 30000,
  TradeDesc: '促銷方案',
};
assert.equal(
  checkMac(params, 'pwFHCqoQZGmho4w6', 'EkRm7iFT261dpevs', 'sha256'),
  '6C51C9E6888DE861FD62FB1DD17029FC742634498FD813DC43D4243B5685B840',
);
console.log('CheckMacValue OK');
