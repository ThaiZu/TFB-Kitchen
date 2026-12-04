<?php
/** Stock actuel : prix (catalogue du magasin) et ventes du jour (statistiques tirées des transactions), sans nouvelle route API. */
require __DIR__.'/../vendor/autoload.php';
use App\Kitchen\app\Repositories\Production\ProductionDayRepository;
use App\Kitchen\app\Services\Production\ProductionDayService;
use App\Kitchen\core\Http\ApiClient;
use App\Kitchen\core\Support\GlobalRegistry;

$api=new class extends ApiClient {
 public array $calls=[];public bool $catalogFails=false;public bool $salesFail=false;public bool $wrapped=false;
 public function __construct() {}
 public function get($url,$decode=true){
  $this->calls[]=$url;
  if(str_contains($url,'/products/available')){
   if($this->catalogFails)return ['success'=>false,'code'=>503];
   $rows=[
    ['id'=>1,'name'=>'Croissant','base_name'=>'Croissant','portion_price_gross'=>'1.40','portion_price'=>'1.15','suggested_sale_price'=>'1.00'],
    ['id'=>2,'name'=>'Pain  au chocolat ','base_name'=>null,'portion_price_gross'=>'0.00','portion_price'=>'1.60','suggested_sale_price'=>'1.00'],
    ['id'=>3,'name'=>'Éclair','base_name'=>'Éclair','portion_price_gross'=>'0','portion_price'=>null,'suggested_sale_price'=>'2.80'],
    ['id'=>4,'name'=>'Tarte','base_name'=>'Tarte','portion_price_gross'=>'0','portion_price'=>'0','suggested_sale_price'=>'1.00'],
    ['id'=>5,'name'=>'Cookie','base_name'=>'Biscuit','portion_price_gross'=>'1.50'],
    ['id'=>6,'name'=>'Cookie XL','base_name'=>'Biscuit','portion_price_gross'=>'2.50'],
    ['id'=>'x','name'=>'Broken'],
   ];
   return ['success'=>true,'data'=>$this->wrapped?['data'=>$rows]:$rows];
  }
  if(str_contains($url,'/statistics/production-planning')){
   if($this->salesFail)return ['success'=>false,'code'=>500];
   return ['success'=>true,'data'=>['summary'=>['total_sales'=>99],'products'=>[
    ['group_name'=>'Shop','categories'=>[
     ['category_name'=>'Pastries','products'=>[
      ['product_name'=>'croissant','quantity'=>30,'full_product_equivalent'=>30],
      ['product_name'=>'Pain au chocolat','quantity'=>4],
      ['product_name'=>'Tarte','quantity'=>3,'full_product_equivalent'=>'1.5'],
      ['product_name'=>'Biscuit','quantity'=>7,'full_product_equivalent'=>7],
      ['product_name'=>'Unknown','quantity'=>2,'full_product_equivalent'=>2],
     ]],
     ['category_name'=>'Others','products'=>[['product_name'=>'Croissant','quantity'=>8,'full_product_equivalent'=>8]]],
    ]],
   ]]];
  }
  throw new RuntimeException('Unexpected GET '.$url);
 }
};
$checks=0;$check=static function(bool $ok,string $label)use(&$checks):void{++$checks;if(!$ok)throw new RuntimeException($label);};
GlobalRegistry::set('user',['shop_id'=>7,'device_id'=>3]);$service=new ProductionDayService(new ProductionDayRepository($api));

$result=$service->stockValues('2026-12-04');$data=$result['data']??[];$prices=(array)($data['prices']??[]);$sold=(array)($data['sold']??[]);
$check($result['success']===true&&$data['date']==='2026-12-04','Values for the asked day');
$check($api->calls===['/shops/7/products/available','/shops/7/statistics/production-planning?date_from=2026-12-04&date_to=2026-12-04'],'Only swagger routes, shop resolved on the server, no use_dayparts nor empty week_days');
$check($data['currency']==='EUR','Currency defaults to EUR');
$check($prices===[1=>1.4,2=>1.6,3=>2.8,5=>1.5,6=>2.5],'Price: portion_price_gross, then portion_price, then suggested_sale_price; the 1.00 placeholder and bad ids are skipped');
$check(($sold[1]??null)===38.0,'Sales of one product add up across categories, names matched without case');
$check(($sold[2]??null)===4.0,'Name matched after trimming and collapsing spaces; quantity used without full product equivalent');
$check(($sold[4]??null)===1.5,'Full product equivalent wins for portions');
$check(!isset($sold[5])&&!isset($sold[6]),'A base name shared by two products is ambiguous and dropped');
$check(count($sold)===3,'Unknown names are dropped');
$check(json_encode(['prices'=>$data['prices'],'sold'=>$data['sold']])==='{"prices":{"1":1.4,"2":1.6,"3":2.8,"5":1.5,"6":2.5},"sold":{"1":38,"2":4,"4":1.5}}','Maps are JSON objects keyed by product id');

$api->wrapped=true;$check(((array)$service->stockValues('2026-12-04')['data']['prices'])===[1=>1.4,2=>1.6,3=>2.8,5=>1.5,6=>2.5],'Paginated catalogue envelope is read too');$api->wrapped=false;
$api->salesFail=true;$partial=$service->stockValues('2026-12-04');$check($partial['success']===true&&$partial['data']['sold']===null&&count((array)$partial['data']['prices'])===5,'Sales unavailable: prices still served, sold is null');$api->salesFail=false;
$api->catalogFails=true;$check($service->stockValues('2026-12-04')===['success'=>false,'code'=>503],'Catalogue unavailable: 503');$api->catalogFails=false;
$calls=count($api->calls);
$check($service->stockValues('04/12/2026')['code']===422&&count($api->calls)===$calls,'Bad date refused before any API call');
GlobalRegistry::set('user',['shop_id'=>0]);$check($service->stockValues('2026-12-04')['code']===422&&count($api->calls)===$calls,'No shop, no API call');

$dispatcher=FastRoute\simpleDispatcher(require __DIR__.'/../src/core/Bootstrap/routes.php');
$check($dispatcher->dispatch('GET','/production-day/stock-values')[0]===FastRoute\Dispatcher::FOUND,'Kitchen route /production-day/stock-values');
$check($dispatcher->dispatch('POST','/production-day/stock-values')[0]!==FastRoute\Dispatcher::FOUND,'Read only');
echo "Kitchen production day stock values: $checks checks PASS\n";
