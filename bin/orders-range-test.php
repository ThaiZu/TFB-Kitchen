<?php
/*
 * Commandes à venir (/orders) : période, lignes, catégories, rendu.
 *
 * Vérifie le service pur (OrderRangeBook), l'assemblage des trois sources de
 * l'API (OrderService::getRangeBook) et l'écran dans les cinq langues. Écrit
 * les pages rendues dans KITCHEN_ORDERS_FIXTURE_DIR pour
 * bin/orders-range-browser-test.cjs.
 */
require __DIR__.'/../vendor/autoload.php';
$_SERVER['SERVER_NAME']='localhost';$_SERVER['REQUEST_METHOD']='GET';$_SERVER['REQUEST_URI']='/kitchen/orders';
foreach (['JWT_SECRET','JWT_ISSUER','JWT_ACCESS_TOKEN_EXPIRY','JWT_REFRESH_TOKEN_EXPIRY','DEFAULT_COUNTRY','CURRENCY','CURRENCY_SYMBOL','APP_NAME','APP_DESC'] as $key) $_ENV[$key]=getenv($key) ?: ($key==='JWT_SECRET'?'test-only-orders-secret':'');
require __DIR__.'/../config/app.php';require __DIR__.'/../src/core/Support/functions.php';

use App\Kitchen\app\Http\Controllers\Order\OrderController;
use App\Kitchen\app\Models\Knowledge\Product\ProductModel;
use App\Kitchen\app\Models\Order\OrderModel;
use App\Kitchen\app\Repositories\Order\OrderRepository;
use App\Kitchen\app\Services\Knowledge\Product\ProductService;
use App\Kitchen\app\Services\Order\OrderRangeBook;
use App\Kitchen\app\Services\Order\OrderService;
use App\Kitchen\core\Http\ApiClient;
use App\Kitchen\core\Support\GlobalRegistry;

$checks=0;$expect=function($value,$message)use(&$checks){++$checks;if(!$value)throw new RuntimeException($message);};

// ── La période ──
$today='2026-12-18';
$expect(OrderRangeBook::range(null,null,$today)===['2026-12-18','2026-12-25'],'Default period: today to today + 7');
$expect(OrderRangeBook::range('2026-12-20','2026-12-22',$today)===['2026-12-20','2026-12-22'],'Explicit period kept');
$expect(OrderRangeBook::range('2026-12-22','2026-12-20',$today)===['2026-12-20','2026-12-22'],'Reversed bounds put back in order');
$expect(OrderRangeBook::range('2026-02-30','nope',$today)===['2026-12-18','2026-12-25'],'Unreadable dates fall back to the default');
$expect(OrderRangeBook::range('2026-12-20',null,$today)===['2026-12-20','2026-12-27'],'Missing end: start + 7');
$expect(OrderRangeBook::range('2026-01-01','2026-12-31',$today)===['2026-01-01','2026-01-31'],'Period capped at 31 days');
$expect(count(OrderRangeBook::days('2026-12-18','2026-12-25'))===8,'Eight days from today to J+7');
$expect(OrderRangeBook::addDays('2026-03-28',2)==='2026-03-30','Day arithmetic ignores clock changes');

// ── Les données ──
$client=fn($name,$b2b=false)=>$b2b?['is_b2b'=>true,'company_name'=>$name,'phone'=>'01 00 00 00 00']:['is_b2b'=>false,'name'=>$name,'surname'=>'','phone'=>'06 00 00 00 00'];
$line=fn($id,$name,$q,$piece=true)=>['id'=>$id*10,'id_product'=>$id,'name'=>$name,'quantity'=>$q,'is_piece_based'=>$piece?1:0];
$orders=[
    ['id'=>4812,'channel'=>'web','pick_up_datetime'=>'2026-12-18 09:30:00','order_status'=>'picked_up','client'=>$client('Hôtel du Parc',true),
        'products'=>[$line(1,'Baguette tradition',20),$line(5,'Croissant',30),$line(1,'Baguette tradition',5)]],
    ['id'=>4813,'channel'=>'web','fulfilment_mode'=>'delivery','comment'=>'Sac papier <b>test</b>','pick_up_datetime'=>'2026-12-24 10:00:00','order_status'=>'new','client'=>$client('Claire <script>alert(1)</script>'),
        'products'=>[$line(11,'Bûche chocolat-praliné 6 pers.',1)+['note'=>'Sans <i>sucre</i>', 'configuration_text'=>'12 Thon & 8 <b>Club</b>'],$line(1,'Baguette tradition',4)]],
    ['id'=>4814,'channel'=>'shop','pick_up_datetime'=>'2026-12-24 08:15:00','order_status'=>'In_Production','client'=>$client('Mme Petit'),'products'=>[]],
    ['id'=>4815,'pick_up_datetime'=>'2026-12-23 16:00:00','order_status'=>'surprise','client'=>$client('J. Martin'),'products'=>[]],
    ['id'=>4816,'pick_up_datetime'=>'2027-01-04 09:00:00','order_status'=>'new','client'=>$client('Hors période'),'products'=>[$line(5,'Croissant',2)]],
    ['id'=>4817,'pick_up_datetime'=>'2026-12-20 12:00:00','order_status'=>'completed','client'=>$client('S. Bernard'),
        'products'=>[$line(30,'Pâté en croûte',1.5,false),$line(99,'Produit retiré du catalogue',2)]],
];
$details=[
    4814=>['id'=>4814,'pick_up_datetime'=>'2026-12-24 08:15:00','order_status'=>'in_production','client'=>$client('Mme Petit'),
        'products'=>[$line(12,'Bûchette individuelle',6),$line(1,'Baguette tradition',2)]],
];
$catalog=[
    ['id'=>1,'name'=>'Baguette tradition','id_category'=>3,'category_name'=>'Boulangerie'],
    ['id'=>5,'name'=>'Croissant','id_category'=>4,'category_name'=>'Viennoiserie'],
    ['id'=>11,'name'=>'Bûche chocolat-praliné 6 pers.','id_category'=>9,'category_name'=>'Bûches de Noël'],
    ['id'=>12,'name'=>'Bûchette individuelle','id_category'=>9,'category_name'=>'Bûches de Noël'],
    ['id'=>30,'name'=>'Pâté en croûte','id_category'=>null,'category_name'=>'Traiteur'],
];

// ── Le service pur ──
$trays = new OrderModel(['id'=>2,'pick_up_datetime'=>'2026-12-18 10:00:00',
    'products'=>[
        $line(10,'Plateau',2)+['configuration_text'=>'2 × (12 Thon, 8 Club)', 'note'=>'Sans sel'],
        $line(10,'Plateau',1)+['configuration_text'=>'12 Poulet, 8 Club', 'note'=>'Sans sel'],
        $line(10,'Plateau',1)+['note'=>'Sans sel'],
    ]]);
$trayLines=(new OrderRangeBook())->build([$trays], [], $today, $today)['orders'][0]['lines'];
$expect(array_column($trayLines,'q')===[2.0,1.0,1.0]
    && array_column($trayLines,'configuration')===['2 × (12 Thon, 8 Club)','12 Poulet, 8 Club']
    && array_column($trayLines,'note')===array_fill(0,3,'Sans sel'),'Preserve each purchased composition and its instructions');
$instructions = new OrderModel(['id'=>1,'pick_up_datetime'=>'2026-12-18 10:00:00','comment'=>'Sac papier',
    'products'=>[$line(1,'Pain',1)+['note'=>'Sans sel'],$line(1,'Pain',2)+['note'=>'Tranché']]]);
$card=(new OrderRangeBook())->build([$instructions], [], $today, $today)['orders'][0];
$expect($card['comment']==='Sac papier' && array_column($card['lines'],'note')===['Sans sel','Tranché'],'Different instructions stay on separate lines');
// Un quart n'est pas une tarte : chaque portion a sa ligne, son total et son nom.
$part=fn(?string $type,float $q)=>$line(7,'Tarte aux fraises',$q)+['id_product_portion'=>$type===null?null:31,'product_portion_type'=>$type];
$cut=['id'=>4820,'pick_up_datetime'=>'2026-12-18 10:00:00','order_status'=>'new','client'=>$client('Portions'),
    'products'=>[$part('ONE_QUARTER',2),$part(null,1),$part('ONE_HALF',1),$part('ONE_QUARTER',1),$part('WHOLE',1)]];
$parts=(new OrderRangeBook())->build([new OrderModel($cut)],[],$today,$today);
$expect($parts['orders'][0]['lines']===[['p'=>'p7-one_quarter','q'=>3.0],['p'=>'p7','q'=>2.0],['p'=>'p7-one_half','q'=>1.0]],'Portions stay apart, whole products together');
$expect(array_map(fn($p)=>[$p['id'],$p['part']??null],$parts['products'])===[['p7',null],['p7-one_half','1/2'],['p7-one_quarter','1/4']],'Whole first, then the biggest portion');
foreach(['ONE_QUARTER'=>'1/4','one_half'=>'1/2','THREE_QUARTERS'=>'3/4','WHOLE'=>null,'WEIGHT'=>null,''=>null,'SLICE'=>'SLICE'] as $type=>$want)
    $expect((new OrderModel(['products'=>[['product_portion_type'=>$type]]]))->getProducts()[0]->getPortionLabel()===$want,'Portion '.$type);
$models=array_map(fn($o)=>new OrderModel($o),$orders);
$book=(new OrderRangeBook())->build($models,OrderRangeBook::categoryIndex(array_map(fn($p)=>new ProductModel($p),$catalog)),'2026-12-18','2026-12-25',[4815]);
$ids=array_column($book['orders'],'id');
$expect($ids===[4812,4817,4815,4814,4813],'Orders in range, sorted by day then time; out-of-range order dropped');
$byId=array_column($book['orders'],null,'id');
$expect($byId[4812]['lines']===[['p'=>'p1','q'=>25.0],['p'=>'p5','q'=>30.0]],'Two lines of the same product merged');
$expect($byId[4812]['b2b']===true&&$byId[4812]['client']==='Hôtel du Parc'&&$byId[4812]['time']==='09:30','Client, type and time kept');
$expect($byId[4814]['status']==='in_production'&&$byId[4815]['status']==='unknown','Status normalised; unknown status kept as unknown');
foreach(['cancelled','Canceled',' CANCELLED '] as $raw)$expect((new OrderModel(['order_status'=>$raw]))->getState()==='cancelled'&&(new OrderModel(['order_status'=>$raw]))->isClosed(),'Cancelled, however the API spells it: '.$raw);
// Une commande annulée garde sa place, ses lignes et son jour dans le paquet ; c'est l'écran qui ne la compte plus.
$cancel=fn(array $rows)=>array_map(fn($o)=>new OrderModel($o['id']===4813?['order_status'=>'cancelled']+$o:$o),$rows);
$cancelled=(new OrderRangeBook())->build($cancel($orders),OrderRangeBook::categoryIndex(array_map(fn($p)=>new ProductModel($p),$catalog)),'2026-12-18','2026-12-25',[4815]);
$expect(array_column($cancelled['orders'],'status','id')[4813]==='cancelled','A cancelled order says so in the list');
foreach($cancelled['orders'] as &$one)if($one['id']===4813)$one['status']='new';unset($one);
$expect($cancelled===$book,'Cancelling changes the word only: same orders, days, products and quantities');
$expect(array_column(OrderRangeBook::searchRows($cancel($orders)),'status','id')[4813]==='cancelled','And in the search');
$expect($byId[4815]['known']===false&&$byId[4814]['known']===true,'Order whose lines could not be read is flagged');
$expect(array_column($book['categories'],'name')===['Boulangerie','Bûches de Noël','Traiteur','Viennoiserie',null],'Categories by name, products without category last');
$products=array_column($book['products'],null,'id');
$expect($products['p99']['cat']===OrderRangeBook::NO_CATEGORY,'Product missing from the catalogue has no category');
$expect($products['p30']['piece']===false&&$products['p30']['cat']!==OrderRangeBook::NO_CATEGORY,'Weight product keeps its category even without category id');
$expect(array_column($book['products'],'id')===['p1','p11','p30','p5','p99'],'Products ordered by category, then name');
$expect(count($book['days'])===8&&$book['days'][0]==='2026-12-18','Days of the period listed');

// ── D'où vient la commande : web, comptoir ou livraison ──
$origin=fn(array $data)=>(new OrderModel($data))->getOrigin();
foreach([
    [['channel'=>'web'],'web'],[['source'=>'Webshop'],'web'],[['channel'=>'online'],'web'],[['channel'=>'click'],'web'],
    [['channel'=>'web','fulfilment_mode'=>'collect'],'web'],
    [['channel'=>'shop'],'counter'],[['order_source'=>' Counter '],'counter'],
    [['fulfilment_mode'=>'delivery'],'delivery'],[['channel'=>'web','fulfilment_mode'=>'delivery'],'delivery'],[['channel'=>'shop','is_delivery'=>1],'delivery'],
    [['channel'=>'delivery'],'delivery'],[['channel'=>'web','delivery'=>['city'=>'Bruxelles']],'delivery'],
    [[],null],[['fulfilment_mode'=>'collect'],null],[['channel'=>'kiosk'],null],[['channel'=>['name'=>'web']],null],[['channel'=>'web','delivery'=>null],'web'],
    // Un bloc « delivery » vide ou sans adresse, joint à toutes les commandes, n'en fait pas des livraisons.
    [['channel'=>'web','is_delivery'=>false,'delivery'=>['address'=>null,'city'=>null]],'web'],[['channel'=>'web','is_delivery'=>false,'delivery'=>['city'=>'Bruxelles']],'web'],
    [['channel'=>'web','delivery'=>['address'=>null,'city'=>'']],'web'],[['channel'=>'web','delivery'=>['method'=>'pickup','fee'=>0]],'web'],[['channel'=>'web','delivery'=>[]],'web'],
    [['delivery'=>['address'=>['street'=>'Rue Haute 1','city'=>null]]],'delivery'],[['delivery'=>['address'=>['street'=>null]]],null],
    // Les mêmes mots que l'écran Production (OrderLineModel::readChannel).
    [['channel'=>'livraison'],'delivery'],[['channel'=>'Collect'],'web'],
] as [$data,$want])$expect($origin($data)===$want,'Origin of '.json_encode($data).': '.json_encode($want).', got '.json_encode($origin($data)));
$expect(array_map(fn($o)=>$o['origin'],$byId)===[4812=>'web',4817=>null,4815=>null,4814=>'counter',4813=>'delivery'],'Each order carries its origin, null when the API says nothing');

// ── L'assemblage des sources ──
$repository=new class($orders,$details) extends OrderRepository {
    public bool $fail=false;public array $asked=[];
    public function __construct(public array $orders,public array $details){}
    public function getByShopRange(int $shopId,string $from,string $to):?array{
        if($this->fail)return null;
        return array_map(fn($o)=>new OrderModel($o),$this->orders);
    }
    public array $byShop=[];
    public function getByShop(int $shopId,?string $date=null,?string $clientName=null,bool $pendingOnly=true):array{
        $this->byShop=[$shopId,$date,$clientName,$pendingOnly];
        return $this->fail?[]:array_map(fn($o)=>new OrderModel($o),$this->orders);
    }
    public array $listRange=[];
    public function getListByShopRange(int $shopId,string $from,string $to):?array{
        $this->listRange=[$shopId,$from,$to];
        if($this->fail)return null;
        return array_map(fn($o)=>new OrderModel($o),$this->orders);
    }
    public function getManyByIds(array $ids):array{
        $this->asked=$ids;$out=[];
        foreach($ids as $id)if(isset($this->details[$id]))$out[$id]=new OrderModel($this->details[$id]);
        return $out;
    }
};
$products=new class($catalog) extends ProductService {
    public bool $fail=false;
    public function __construct(public array $catalog){}
    public function getAvailableToSale(array $options=[]){
        if($this->fail)throw new RuntimeException('PRODUCT_CATALOG_UNAVAILABLE');
        return array_map(fn($p)=>new ProductModel($p),$this->catalog);
    }
};
GlobalRegistry::set('user',['shop_id'=>7,'device_id'=>16]);
$service=new OrderService($repository,$products,new OrderRangeBook());
$result=$service->getRangeBook('2026-12-18','2026-12-25');
$expect($result['available']&&$result['catalog'],'Range book available');
$expect($repository->asked===[4814,4815],'Only orders without lines are fetched in detail');
$expect($result['without_lines']===1,'Unreadable detail counted');
$byId=array_column($result['book']['orders'],null,'id');
$expect(array_column($byId[4814]['lines'],'p')===['p12','p1'],'Detail lines replace the empty list entry');
$repository->orders[3]['order_status']='cancelled';
$expect($service->getRangeBook('2026-12-18','2026-12-25')['without_lines']===0,'A cancelled order without lines raises no warning: nothing to prepare');
$repository->orders[3]['order_status']='surprise';
$expect($byId[4814]['origin']==='counter','Origin given by the list kept when the detail does not repeat it');
$repository->details[4814]['fulfilment_mode']='delivery';
$expect(array_column($service->getRangeBook('2026-12-18','2026-12-25')['book']['orders'],'origin','id')[4814]==='delivery','Origin given by the detail used too');
unset($repository->details[4814]['fulfilment_mode']);
$products->fail=true;
$noCatalog=$service->getRangeBook('2026-12-18','2026-12-25');
$expect(!$noCatalog['catalog']&&array_column($noCatalog['book']['categories'],'id')===[OrderRangeBook::NO_CATEGORY],'Without the catalogue, everything is "no category" but still listed');
$products->fail=false;
$repository->fail=true;
$expect(!$service->getRangeBook('2026-12-18','2026-12-25')['available'],'List failure distinguished from an empty period');
$repository->fail=false;
GlobalRegistry::set('user',['shop_id'=>0]);
$expect(!$service->getRangeBook('2026-12-18','2026-12-25')['available'],'No shop, no orders');
GlobalRegistry::set('user',['shop_id'=>7,'device_id'=>16]);

// ── La recherche par client et les dernières commandes ──
$rows=OrderRangeBook::searchRows(array_merge($models,[
    new OrderModel(['id'=>4900,'pick_up_datetime'=>null,'client'=>$client('Sans date')]),
    new OrderModel(['id'=>4901,'pick_up_datetime'=>'2026-12-30','order_status'=>'NEW']),
]));
$expect(array_column($rows,'id')===[4901,4817,4816,4815,4814,4813,4812],'Search list: last placed first, whatever the pickup day; an order without pickup date is left out');
$expect($rows[0]===['id'=>4901,'date'=>'2026-12-30','time'=>null,'client'=>null,'phone'=>null,'status'=>'new','origin'=>null],'Search row without time or client');
$expect($rows[6]===['id'=>4812,'date'=>'2026-12-18','time'=>'09:30','client'=>'Hôtel du Parc','phone'=>'01 00 00 00 00','status'=>'picked_up','origin'=>'web'],'Search row: company name and phone, and nothing more than the panel shows');
$found=$service->getSearchList('2026-12-18');
$expect($repository->listRange===[7,'2026-11-18','2027-03-18'],'Search covers the last 30 days and the next 90');
$expect(count($found??[])===6&&$found[0]['id']===4817,'Search list served');
$repository->fail=true;
$expect($service->getSearchList('2026-12-18')===null,'Search list failure distinguished from no order');
$repository->fail=false;
GlobalRegistry::set('user',['shop_id'=>0]);
$expect($service->getSearchList('2026-12-18')===null,'No shop, no search');
GlobalRegistry::set('user',['shop_id'=>7,'device_id'=>16]);

$api=new class extends ApiClient {
    public array $asked=[];public array $answer=[];
    public function __construct(){}
    public function getMany(array $endpoints,int $concurrency=8):array{$this->asked=$endpoints;return array_map(fn()=>$this->answer,$endpoints);}
};
$real=new OrderRepository($api);
$api->answer=['success'=>true,'data'=>[$orders[0],'garbage'],'error'=>[]];
$list=$real->getListByShopRange(7,'2026-11-18','2027-03-18');
$expect(count($list)===1&&$list[0]->getId()===4812,'List rows read, unreadable ones skipped');
$expect(array_values($api->asked)===['/shops/7/client-orders?date_from=2026-11-18&date_to=2027-03-18'],'One light call, without the order lines');
$api->answer=['success'=>false,'data'=>[],'error'=>404];
$expect($real->getListByShopRange(7,'2026-11-18','2027-03-18')===[],'404 = no order in the period, not a failure');
$api->answer=['success'=>false,'data'=>[],'error'=>500];
$expect($real->getListByShopRange(7,'2026-11-18','2027-03-18')===null,'500 = failure');
$api->answer=['success'=>true,'data'=>null,'error'=>[]];
$expect($real->getListByShopRange(7,'2026-11-18','2027-03-18')===null,'Unreadable answer = failure');

// ── L'écran ──
$dir=getenv('KITCHEN_ORDERS_FIXTURE_DIR')?:sys_get_temp_dir().'/kitchen-orders';if(!is_dir($dir))mkdir($dir,0777,true);
$container=require __DIR__.'/../src/core/Container/Container.php';
$container->set(OrderService::class,$service);
$render=function(array $get)use($container){
    $_GET=$get+['url'=>'orders'];
    ob_start();$container->get(OrderController::class)->index();return ob_get_clean();
};
$keys=null;
foreach(['pl','en','fr','nl','it'] as $lang){
    GlobalRegistry::set('lang_code',$lang);
    $html=$render(['from'=>'2026-12-18','to'=>'2026-12-25']);
    $dom=new DOMDocument();@$dom->loadHTML('<?xml encoding="utf-8"?>'.$html);$xpath=new DOMXPath($dom);
    $expect(!str_contains($html,'<script>alert(1)</script>'),'Client name never reaches the page unescaped ('.$lang.')');
    $data=json_decode($xpath->query('//script[@id="orData"]')->item(0)->textContent,true);
    $expect($data['from']==='2026-12-18'&&$data['to']==='2026-12-25'&&count($data['orders'])===5,'Period data embedded ('.$lang.')');
    $i18n=json_decode($xpath->query('//script[@id="orI18n"]')->item(0)->textContent,true);
    $own=array_keys(array_filter($i18n,fn($k)=>str_starts_with($k,'or_'),ARRAY_FILTER_USE_KEY));
    $base=array_values(array_filter($own,fn($k)=>!preg_match('/_(few|many)$/',$k)));sort($base);
    $keys??=$base;
    $expect($base===$keys,'Same screen texts in every language ('.$lang.')');
    $expect(str_contains($i18n['order_number']??'','{id}')&&!str_contains($i18n['order_number'],'#'),'Order number written in words ('.$lang.')');
    // Les mots d'état viennent du kit, les mêmes sur tous les écrans.
    $kit=json_decode($xpath->query('//script[@id="kitData"]')->item(0)->textContent,true);
    foreach(OrderModel::STATES as $k)$expect(trim($kit['text']['order_states'][$k]??'')!=='','Status text '.$k.' ('.$lang.')');
    foreach(['web','counter','delivery'] as $k)$expect(trim($i18n['or_origin_'.$k]??'')!=='','Origin text '.$k.' ('.$lang.')');
    if($lang==='pl')foreach(['or_n_orders','or_n_pieces','or_more','or_n_cancelled'] as $k)$expect(isset($i18n[$k.'_few'],$i18n[$k.'_many']),'Polish plural forms for '.$k);
    $expect($xpath->query('//input[@id="orFrom" and @value="2026-12-18"] | //input[@id="orTo" and @value="2026-12-25"]')->length===2,'Dates in the form ('.$lang.')');
    $pressed = date('Y-m-d') === '2026-12-18' ? 'true' : 'false';
    $expect($xpath->query('//button[@name="preset" and @value="week" and @aria-pressed="'. $pressed .'"]')->length===1,'7-day preset selected only if it matches today ('.$lang.')');
    $expect($xpath->query('//*[@id="orWithoutLines" and @data-count="1"]')->length===1,'Unread order count passed to the page ('.$lang.')');
    $expect($xpath->query('//h1')->item(0)?->textContent===$i18n['or_title'],'Localized title ('.$lang.')');
    $expect($xpath->query('//*[@id="orViews"]/button')->length===3&&$xpath->query('//*[@id="orViews"]/button[@data-view="hours"]')->item(0)?->textContent===($i18n['or_by_hour']??null),'Three views, by hour included ('.$lang.')');
    $expect(str_contains($i18n['or_hour']??'','{h}')&&isset($i18n['or_no_hour'],$i18n['or_hours_nav']),'Hour texts ('.$lang.')');
    $find=$xpath->query('//button[@id="orFind" and @aria-expanded="false" and @aria-controls="orFindPanel"]')->item(0);
    $expect($find!==null&&trim($find->textContent)!=='','Search button ('.$lang.')');
    $expect($xpath->query('//*[@id="orFindPanel" and @hidden]//input[@type="search"]')->length===1,'Search panel closed at first, with one field ('.$lang.')');
    $expect(str_contains($i18n['or_last_orders']??'','5')&&isset($i18n['or_loading'],$i18n['or_no_result'],$i18n['or_unavailable']),'Search texts ('.$lang.')');
    if(in_array($lang,['fr','pl'],true))file_put_contents($dir.'/week'.($lang==='fr'?'':'-'.$lang).'.html',$html);
}
GlobalRegistry::set('lang_code','fr');

// ── La relecture de l'écran, et le signal d'arrivée ──
// La tablette reste ouverte sur /orders toute la journée : sans relecture,
// elle montre encore l'état du moment où la page a été ouverte.
$ajax=function(string $method,array $get)use($container){
    $_GET=$get+['url'=>'orders'];
    ob_start();$container->get(OrderController::class)->$method();return json_decode(ob_get_clean(),true);
};
$live=$ajax('rangeData',['from'=>'2026-12-18','to'=>'2026-12-25']);
preg_match('#id="orData">(.*?)</script>#s',$render(['from'=>'2026-12-18','to'=>'2026-12-25']),$m);
$expect($live['available']===true&&$live['book']==json_decode($m[1],true),'Re-read serves exactly the book the page embeds');
$expect(isset($live['book']['today'],$live['book']['root'])&&$live['without_lines']===1&&$live['catalog']===true,'Re-read carries the day, the root and the unread count');
$expect($ajax('rangeData',[])['book']['from']===date('Y-m-d'),'Re-read without dates falls back on the default period');
$repository->fail=true;
$expect($ajax('rangeData',['from'=>'2026-12-18','to'=>'2026-12-25'])===['available'=>false],'List down: the screen is told, and keeps what it has');
$repository->fail=false;

$count=$ajax('pendingCount',[]);
$open=array_values(array_filter($repository->orders,fn($o)=>!(new OrderModel($o))->isClosed()));
$expect($repository->byShop===[7,date('Y-m-d'),null,true],'Counter still asks for today only');
$expect($count['total']===count($open)&&isset($count['collect'],$count['delivery']),'Counter: today\'s orders left to prepare');
$expect($count['latest']===max(array_map(fn($o)=>(int)$o['id'],$open)),'Counter: the highest order number, so the tablet rings even when the total does not move');

// Un seul jour, avec une commande sans heure de retrait : la vue par heure.
$repository->orders[]=['id'=>4818,'pick_up_datetime'=>'2026-12-24','order_status'=>'new','client'=>$client('Sans horaire'),'products'=>[$line(5,'Croissant',3)]];
file_put_contents($dir.'/day.html',$render(['from'=>'2026-12-24','to'=>'2026-12-24','view'=>'hours']));
array_pop($repository->orders);
// Des portions : un quart, une moitié et une tarte entière dans la même commande.
$week=$repository->orders;$repository->orders=[$cut];
file_put_contents($dir.'/portions.html',$render(['from'=>'2026-12-18','to'=>'2026-12-18']));
$repository->orders=$week;
// Deux commandes annulées, dont une aux articles non lus.
foreach([1,3] as $i)$repository->orders[$i]['order_status']='cancelled';
file_put_contents($dir.'/cancelled.html',$render(['from'=>'2026-12-18','to'=>'2026-12-25']));
foreach([1=>'new',3=>'surprise'] as $i=>$was)$repository->orders[$i]['order_status']=$was;
$html=$render(['preset'=>'today','from'=>'2026-01-01','to'=>'2026-01-05']);
$expect(str_contains($html,'value="'.date('Y-m-d').'"'),'Preset wins over typed dates');
// L'ancienne adresse ?date= ouvre ce jour-là, sauf si la page donne déjà ses dates.
foreach([[['date'=>'2026-12-24'],'2026-12-24','2026-12-24'],[['date'=>'2026-12-24','from'=>'2026-12-18','to'=>'2026-12-20'],'2026-12-18','2026-12-20'],[['date'=>'nope'],date('Y-m-d'),OrderRangeBook::addDays(date('Y-m-d'),7)],[['date'=>['x']],date('Y-m-d'),OrderRangeBook::addDays(date('Y-m-d'),7)]] as [$get,$from,$to]){
    $html=$render($get);
    $expect(str_contains($html,'id="orFrom" value="'.$from.'"')&&str_contains($html,'id="orTo" value="'.$to.'"'),'Old address '.json_encode($get));
}
$html=$render([]);
$expect(str_contains($html,'value="week" aria-pressed="true"'),'Default dates select the week preset');
$expect(str_contains($html,'id="orFrom" value="'.date('Y-m-d').'"')&&str_contains($html,'id="orTo" value="'.OrderRangeBook::addDays(date('Y-m-d'),7).'"'),'Default screen: today to J+7');
$repository->fail=true;
$html=$render(['from'=>'2026-12-18','to'=>'2026-12-25']);
$expect(str_contains($html,'class="k-msg is-error" role="alert"')&&!str_contains($html,'id="orData"')&&!str_contains($html,'orders-range.js'),'Unavailable list: a message, no empty screen');
$expect(preg_match('/<a class="k-btn-p" href="">/',$html)===1&&str_contains($html,'<a class="or-btn" href='),'Unavailable list: try the same address again, the only red button');
$expect(str_contains($html,'id="orFind"')&&str_contains($html,'orders-search.js')&&str_contains($html,'id="orI18n"'),'Search still offered when the period could not be loaded');
file_put_contents($dir.'/unavailable.html',$html);
$search=function()use($container){ob_start();$container->get(OrderController::class)->search();return json_decode(ob_get_clean(),true);};
$expect($search()===['available'=>false],'Search answer: failure');
$repository->fail=false;
$answer=$search();
$expect($answer['available']===true&&$answer['today']===date('Y-m-d')&&count($answer['orders'])===6,'Search answer: today and the orders');
$repository->fail=true;
$repository->fail=false;$products->fail=true;
$html=$render(['from'=>'2026-12-18','to'=>'2026-12-25']);
$fr=json_decode(file_get_contents(__DIR__.'/../src/core/I18n/translations/page/fr/orders.json'),true);
$expect(str_contains($html,htmlspecialchars($fr['or_catalog_missing'],ENT_QUOTES)),'Catalogue failure notice shown');
file_put_contents($dir.'/nocatalog.html',$html);
$products->fail=false;

$dispatcher=FastRoute\simpleDispatcher(require __DIR__.'/../src/core/Bootstrap/routes.php');
$expect($dispatcher->dispatch('GET','/orders')[0]===FastRoute\Dispatcher::FOUND,'Registered route /orders');
$expect($dispatcher->dispatch('GET','/ajax/orders/search')[0]===FastRoute\Dispatcher::FOUND,'Registered route /ajax/orders/search');
echo "Kitchen orders range: $checks checks PASS\n";
