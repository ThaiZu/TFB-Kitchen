<?php
/** Stock actuel : taille de fournée par produit, lue sur le catalogue de production existant, pour arrondir les recuissons. */
require __DIR__.'/../vendor/autoload.php';
use App\Kitchen\app\Repositories\Production\ProductionDayRepository;
use App\Kitchen\app\Services\Production\ProductionDayService;
use App\Kitchen\core\Http\ApiClient;
use App\Kitchen\core\Support\GlobalRegistry;

$api=new class extends ApiClient {
 public array $calls=[];public bool $fails=false;public bool $wrapped=false;public bool $throws=false;
 public function __construct() {}
 public function get($url,$decode=true){
  $this->calls[]=$url;
  if($this->throws)throw new RuntimeException('network');
  if(!str_contains($url,'/production/products'))throw new RuntimeException('Unexpected GET '.$url);
  if($this->fails)return ['success'=>false,'code'=>502];
  $rows=[
   ['id_product'=>1,'name'=>'Croissant','batch_size'=>24],
   ['id_product'=>2,'name'=>'Baguette','batch_size'=>'20.00'],
   ['id'=>3,'name'=>'Quiche (kg)','batch_size'=>'2.5'],
   ['id_product'=>4,'name'=>'Éclair','batch_size'=>null],
   ['id_product'=>5,'name'=>'Tarte','batch_size'=>0],
   ['id_product'=>6,'name'=>'Cookie'],
   ['id_product'=>7,'name'=>'Négatif','batch_size'=>-6],
   'broken',
  ];
  return ['success'=>true,'data'=>$this->wrapped?['items'=>$rows,'total'=>8]:$rows];
 }
};
$checks=0;$check=static function(bool $ok,string $label)use(&$checks):void{++$checks;if(!$ok)throw new RuntimeException($label);};
GlobalRegistry::set('user',['shop_id'=>7,'device_id'=>3]);$service=new ProductionDayService(new ProductionDayRepository($api));

$result=$service->batches();$sizes=(array)($result['data']['sizes']??[]);
$check($result['success']===true,'Batch sizes served');
$check($api->calls===['/shops/7/production/products'],'Only the existing production catalogue route, shop resolved on the server');
$check($sizes===[1=>24.0,2=>20.0,3=>2.5],'Declared sizes only: null, zero, missing and negative sizes are left out (proposals then go by the unit)');
$check(json_encode($result['data'])==='{"sizes":{"1":24,"2":20,"3":2.5}}','A JSON object keyed by product id');

$api->wrapped=true;$check(((array)$service->batches()['data']['sizes'])===[1=>24.0,2=>20.0,3=>2.5],'Paginated envelope (items) is read too');$api->wrapped=false;
$api->fails=true;$check($service->batches()===['success'=>false,'code'=>503],'Catalogue unavailable: 503, the tablet proposes by the unit');$api->fails=false;
$api->throws=true;$check($service->batches()===['success'=>false,'code'=>503],'Network error: 503');$api->throws=false;
$calls=count($api->calls);
GlobalRegistry::set('user',['shop_id'=>0]);$check($service->batches()['code']===422&&count($api->calls)===$calls,'No shop, no API call');

$empty=new class extends ApiClient {public function __construct() {} public function get($url,$decode=true){return ['success'=>true,'data'=>[]];}};
GlobalRegistry::set('user',['shop_id'=>7]);$none=(new ProductionDayService(new ProductionDayRepository($empty)))->batches();
$check($none['success']===true&&json_encode($none['data'])==='{"sizes":{}}','Empty catalogue: an empty object, not a list');

$dispatcher=FastRoute\simpleDispatcher(require __DIR__.'/../src/core/Bootstrap/routes.php');
$check($dispatcher->dispatch('GET','/production-day/batches')[0]===FastRoute\Dispatcher::FOUND,'Kitchen route /production-day/batches');
$check($dispatcher->dispatch('POST','/production-day/batches')[0]!==FastRoute\Dispatcher::FOUND,'Read only');
echo "Kitchen production day batch sizes: $checks checks PASS\n";
